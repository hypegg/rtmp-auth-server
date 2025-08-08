import { Request, Response, NextFunction } from "express";
import bcrypt from "bcrypt";
import { PrismaClient } from "@prisma/client";
import { logger } from "../utils/logger";
import { validateAuthInput } from "../utils/validation";

const prisma = new PrismaClient();

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    name: string;
    key: string;
  };
}

/**
 * Middleware de autenticação para validar credenciais RTMP
 * Verifica nome de usuário e chave de autenticação
 */
export const authenticateRTMP = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const startTime = Date.now();
  const clientIP = req.ip || req.connection.remoteAddress || "unknown";
  const userAgent = req.get("User-Agent") || "unknown";

  try {
    // Extrair credenciais do corpo da requisição ou query parameters
    const { name, key } = req.body.name && req.body.key ? req.body : req.query;

    // Log da tentativa de autenticação
    logger.info("Tentativa de autenticação RTMP", {
      name: name || "não fornecido",
      ip: clientIP,
      userAgent,
      timestamp: new Date().toISOString(),
    });

    // Validar entrada
    const validation = validateAuthInput({ name, key });
    if (!validation.isValid) {
      await logAuthAttempt({
        userName: name,
        userKey: key ? "fornecida" : "não fornecida",
        ipAddress: clientIP,
        userAgent,
        success: false,
        reason: `Dados inválidos: ${validation.errors.join(", ")}`,
      });

      logger.warn("Dados de autenticação inválidos", {
        errors: validation.errors,
        ip: clientIP,
      });

      res.status(400).json({
        error: "Dados de autenticação inválidos",
        details: validation.errors,
      });
      return;
    }

    // Buscar usuário no banco de dados
    const user = await prisma.user.findFirst({
      where: {
        name: name,
        isActive: true,
        AND: [
          {
            OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
          },
          {
            OR: [{ lockedUntil: null }, { lockedUntil: { lt: new Date() } }],
          },
        ],
      },
    });

    if (!user) {
      await logAuthAttempt({
        userName: name,
        userKey: "fornecida",
        ipAddress: clientIP,
        userAgent,
        success: false,
        reason: "Usuário não encontrado ou inativo",
      });

      logger.warn("Usuário não encontrado ou inativo", {
        name,
        ip: clientIP,
      });

      res.status(401).json({ error: "Credenciais inválidas" });
      return;
    }

    // Verificar se a conta está bloqueada
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      await logAuthAttempt({
        userName: name,
        userKey: "fornecida",
        ipAddress: clientIP,
        userAgent,
        success: false,
        reason: "Conta temporariamente bloqueada",
      });

      logger.warn("Tentativa de acesso a conta bloqueada", {
        name,
        lockedUntil: user.lockedUntil,
        ip: clientIP,
      });

      res.status(423).json({
        error: "Conta temporariamente bloqueada",
        lockedUntil: user.lockedUntil,
      });
      return;
    }

    // Verificar chave de autenticação
    const isValidKey = await bcrypt.compare(key, user.keyHash);

    if (!isValidKey) {
      // Incrementar tentativas de login falhadas
      const newAttempts = user.loginAttempts + 1;
      const shouldLock = newAttempts >= 5;

      await prisma.user.update({
        where: { id: user.id },
        data: {
          loginAttempts: newAttempts,
          lockedUntil: shouldLock
            ? new Date(Date.now() + 15 * 60 * 1000) // 15 minutos
            : null,
        },
      });

      await logAuthAttempt({
        userName: name,
        userKey: "fornecida",
        ipAddress: clientIP,
        userAgent,
        success: false,
        reason: `Chave inválida (tentativa ${newAttempts}/5)`,
      });

      logger.warn("Chave de autenticação inválida", {
        name,
        attempts: newAttempts,
        locked: shouldLock,
        ip: clientIP,
      });

      res.status(401).json({
        error: "Credenciais inválidas",
        attemptsRemaining: shouldLock ? 0 : 5 - newAttempts,
      });
      return;
    }

    // Autenticação bem-sucedida
    await prisma.user.update({
      where: { id: user.id },
      data: {
        lastLoginAt: new Date(),
        loginAttempts: 0,
        lockedUntil: null,
      },
    });

    await logAuthAttempt({
      userName: name,
      userKey: "válida",
      ipAddress: clientIP,
      userAgent,
      success: true,
      reason: "Autenticação bem-sucedida",
    });

    // Adicionar dados do usuário à requisição
    (req as AuthenticatedRequest).user = {
      id: user.id,
      name: user.name,
      key: user.key,
    };

    const duration = Date.now() - startTime;
    logger.info("Autenticação RTMP bem-sucedida", {
      name,
      userId: user.id,
      duration: `${duration}ms`,
      ip: clientIP,
    });

    next();
  } catch (error) {
    const duration = Date.now() - startTime;
    logger.error("Erro durante autenticação RTMP", {
      error: error instanceof Error ? error.message : "Erro desconhecido",
      duration: `${duration}ms`,
      ip: clientIP,
      stack: error instanceof Error ? error.stack : undefined,
    });

    await logAuthAttempt({
      userName: req.body.name || req.query.name || "desconhecido",
      userKey: "erro",
      ipAddress: clientIP,
      userAgent,
      success: false,
      reason: "Erro interno do servidor",
    });

    res.status(500).json({ error: "Erro interno do servidor" });
  }
};

/**
 * Função auxiliar para registrar tentativas de autenticação
 */
async function logAuthAttempt(data: {
  userName?: string;
  userKey?: string;
  ipAddress?: string;
  userAgent?: string;
  success: boolean;
  reason?: string;
}): Promise<void> {
  try {
    await prisma.authLog.create({
      data: {
        userName: data.userName,
        userKey: data.userKey,
        ipAddress: data.ipAddress,
        userAgent: data.userAgent,
        success: data.success,
        reason: data.reason,
      },
    });
  } catch (error) {
    logger.error("Erro ao registrar log de autenticação", {
      error: error instanceof Error ? error.message : "Erro desconhecido",
    });
  }
}

/**
 * Middleware para verificar se o usuário está autenticado
 */
export const requireAuth = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const authReq = req as AuthenticatedRequest;

  if (!authReq.user) {
    res.status(401).json({ error: "Autenticação necessária" });
    return;
  }

  next();
};
