import { Request, Response } from "express";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcrypt";
import { logger, logAuth } from "../utils/logger";
import {
  validateCreateUser,
  validateUpdateUser,
  validateId,
  sanitizeInput,
} from "../utils/validation";

const prisma = new PrismaClient();
const BCRYPT_ROUNDS = parseInt(process.env.BCRYPT_ROUNDS || "12");

/**
 * Controlador para operações de usuário
 */
export class UserController {
  /**
   * Criar novo usuário
   */
  static async createUser(req: Request, res: Response): Promise<void> {
    const clientIP = req.ip || req.connection.remoteAddress || "unknown";

    try {
      // Validar dados de entrada
      const validation = validateCreateUser(req.body);
      if (!validation.isValid) {
        logger.warn("Dados inválidos para criação de usuário", {
          errors: validation.errors,
          ip: clientIP,
        });

        res.status(400).json({
          error: "Dados inválidos",
          details: validation.errors,
        });
        return;
      }

      const { name, key, description, expiresAt, metadata } = validation.data;

      // Verificar se usuário já existe
      const existingUser = await prisma.user.findFirst({
        where: {
          OR: [{ name: name }, { key: key }],
        },
      });

      if (existingUser) {
        const conflict = existingUser.name === name ? "nome" : "chave";

        logAuth({
          action: "create_user_failed",
          username: name,
          success: false,
          ip: clientIP,
          reason: `${conflict} já existe`,
        });

        res.status(409).json({
          error: `Usuário com este ${conflict} já existe`,
        });
        return;
      }

      // Hash da chave
      const keyHash = await bcrypt.hash(key, BCRYPT_ROUNDS);

      // Criar usuário
      const user = await prisma.user.create({
        data: {
          name,
          key,
          keyHash,
          description: description ? sanitizeInput(description) : null,
          expiresAt: expiresAt ? new Date(expiresAt) : null,
          metadata: metadata ? JSON.stringify(metadata) : null,
        },
        select: {
          id: true,
          name: true,
          key: true,
          description: true,
          isActive: true,
          createdAt: true,
          expiresAt: true,
          metadata: true,
        },
      });

      logAuth({
        action: "create_user_success",
        username: name,
        success: true,
        ip: clientIP,
        metadata: { userId: user.id },
      });

      logger.info("Usuário criado com sucesso", {
        userId: user.id,
        name: user.name,
        ip: clientIP,
      });

      res.status(201).json({
        message: "Usuário criado com sucesso",
        user: {
          ...user,
          metadata: user.metadata ? JSON.parse(user.metadata) : null,
        },
      });
    } catch (error) {
      logger.error("Erro ao criar usuário", {
        error: error instanceof Error ? error.message : "Erro desconhecido",
        ip: clientIP,
        stack: error instanceof Error ? error.stack : undefined,
      });

      res.status(500).json({ error: "Erro interno do servidor" });
    }
  }

  /**
   * Listar usuários
   */
  static async listUsers(req: Request, res: Response): Promise<void> {
    const clientIP = req.ip || req.connection.remoteAddress || "unknown";

    try {
      const { page = 1, limit = 10, active, search } = req.query;
      const pageNum = Math.max(1, parseInt(page as string) || 1);
      const limitNum = Math.min(
        100,
        Math.max(1, parseInt(limit as string) || 10)
      );
      const skip = (pageNum - 1) * limitNum;

      // Construir filtros
      const where: any = {};

      if (active !== undefined) {
        where.isActive = active === "true";
      }

      if (search) {
        const searchTerm = sanitizeInput(search as string);
        where.OR = [
          { name: { contains: searchTerm } },
          { description: { contains: searchTerm } },
        ];
      }

      // Buscar usuários
      const [users, total] = await Promise.all([
        prisma.user.findMany({
          where,
          select: {
            id: true,
            name: true,
            key: true,
            description: true,
            isActive: true,
            createdAt: true,
            updatedAt: true,
            expiresAt: true,
            lastLoginAt: true,
            loginAttempts: true,
            lockedUntil: true,
            metadata: true,
          },
          orderBy: { createdAt: "desc" },
          skip,
          take: limitNum,
        }),
        prisma.user.count({ where }),
      ]);

      const totalPages = Math.ceil(total / limitNum);

      logger.info("Lista de usuários consultada", {
        total,
        page: pageNum,
        limit: limitNum,
        ip: clientIP,
      });

      res.json({
        users: users.map((user) => ({
          ...user,
          metadata: user.metadata ? JSON.parse(user.metadata) : null,
        })),
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          totalPages,
          hasNext: pageNum < totalPages,
          hasPrev: pageNum > 1,
        },
      });
    } catch (error) {
      logger.error("Erro ao listar usuários", {
        error: error instanceof Error ? error.message : "Erro desconhecido",
        ip: clientIP,
      });

      res.status(500).json({ error: "Erro interno do servidor" });
    }
  }

  /**
   * Obter usuário por ID
   */
  static async getUserById(req: Request, res: Response): Promise<void> {
    const clientIP = req.ip || req.connection.remoteAddress || "unknown";
    const { id } = req.params;

    try {
      if (!id || !validateId(id)) {
        res.status(400).json({ error: "ID inválido" });
        return;
      }

      const user = await prisma.user.findUnique({
        where: { id },
        select: {
          id: true,
          name: true,
          key: true,
          description: true,
          isActive: true,
          createdAt: true,
          updatedAt: true,
          expiresAt: true,
          lastLoginAt: true,
          loginAttempts: true,
          lockedUntil: true,
          metadata: true,
        },
      });

      if (!user) {
        res.status(404).json({ error: "Usuário não encontrado" });
        return;
      }

      logger.info("Usuário consultado", {
        userId: user.id,
        name: user.name,
        ip: clientIP,
      });

      res.json({
        user: {
          ...user,
          metadata: user.metadata ? JSON.parse(user.metadata) : null,
        },
      });
    } catch (error) {
      logger.error("Erro ao buscar usuário", {
        error: error instanceof Error ? error.message : "Erro desconhecido",
        userId: id,
        ip: clientIP,
      });

      res.status(500).json({ error: "Erro interno do servidor" });
    }
  }

  /**
   * Atualizar usuário
   */
  static async updateUser(req: Request, res: Response): Promise<void> {
    const clientIP = req.ip || req.connection.remoteAddress || "unknown";
    const { id } = req.params;

    try {
      if (!id || !validateId(id)) {
        res.status(400).json({ error: "ID inválido" });
        return;
      }

      // Validar dados de entrada
      const validation = validateUpdateUser(req.body);
      if (!validation.isValid) {
        res.status(400).json({
          error: "Dados inválidos",
          details: validation.errors,
        });
        return;
      }

      const updateData = validation.data;

      // Verificar se usuário existe
      const existingUser = await prisma.user.findUnique({
        where: { id },
      });

      if (!existingUser) {
        res.status(404).json({ error: "Usuário não encontrado" });
        return;
      }

      // Verificar conflitos de nome/chave se estão sendo alterados
      if (updateData.name || updateData.key) {
        const conflicts = await prisma.user.findFirst({
          where: {
            AND: [
              { id: { not: id } },
              {
                OR: [
                  updateData.name ? { name: updateData.name } : {},
                  updateData.key ? { key: updateData.key } : {},
                ].filter((condition) => Object.keys(condition).length > 0),
              },
            ],
          },
        });

        if (conflicts) {
          const conflictField =
            conflicts.name === updateData.name ? "nome" : "chave";
          res.status(409).json({
            error: `Já existe outro usuário com este ${conflictField}`,
          });
          return;
        }
      }

      // Preparar dados para atualização
      const dataToUpdate: any = {};

      if (updateData.name) dataToUpdate.name = updateData.name;
      if (updateData.isActive !== undefined)
        dataToUpdate.isActive = updateData.isActive;
      if (updateData.description !== undefined) {
        dataToUpdate.description = updateData.description
          ? sanitizeInput(updateData.description)
          : null;
      }
      if (updateData.expiresAt !== undefined) {
        dataToUpdate.expiresAt = updateData.expiresAt
          ? new Date(updateData.expiresAt)
          : null;
      }
      if (updateData.metadata !== undefined) {
        dataToUpdate.metadata = updateData.metadata
          ? JSON.stringify(updateData.metadata)
          : null;
      }

      // Hash da nova chave se fornecida
      if (updateData.key) {
        dataToUpdate.key = updateData.key;
        dataToUpdate.keyHash = await bcrypt.hash(updateData.key, BCRYPT_ROUNDS);
        // Reset login attempts quando chave é alterada
        dataToUpdate.loginAttempts = 0;
        dataToUpdate.lockedUntil = null;
      }

      // Atualizar usuário
      const updatedUser = await prisma.user.update({
        where: { id },
        data: dataToUpdate,
        select: {
          id: true,
          name: true,
          key: true,
          description: true,
          isActive: true,
          createdAt: true,
          updatedAt: true,
          expiresAt: true,
          lastLoginAt: true,
          loginAttempts: true,
          lockedUntil: true,
          metadata: true,
        },
      });

      logAuth({
        action: "update_user_success",
        username: updatedUser.name,
        success: true,
        ip: clientIP,
        metadata: {
          userId: updatedUser.id,
          updatedFields: Object.keys(updateData),
        },
      });

      logger.info("Usuário atualizado com sucesso", {
        userId: updatedUser.id,
        name: updatedUser.name,
        updatedFields: Object.keys(updateData),
        ip: clientIP,
      });

      res.json({
        message: "Usuário atualizado com sucesso",
        user: {
          ...updatedUser,
          metadata: updatedUser.metadata
            ? JSON.parse(updatedUser.metadata)
            : null,
        },
      });
    } catch (error) {
      logger.error("Erro ao atualizar usuário", {
        error: error instanceof Error ? error.message : "Erro desconhecido",
        userId: id,
        ip: clientIP,
      });

      res.status(500).json({ error: "Erro interno do servidor" });
    }
  }

  /**
   * Deletar usuário
   */
  static async deleteUser(req: Request, res: Response): Promise<void> {
    const clientIP = req.ip || req.connection.remoteAddress || "unknown";
    const { id } = req.params;

    try {
      if (!id || !validateId(id)) {
        res.status(400).json({ error: "ID inválido" });
        return;
      }

      // Verificar se usuário existe
      const existingUser = await prisma.user.findUnique({
        where: { id },
        select: { id: true, name: true },
      });

      if (!existingUser) {
        res.status(404).json({ error: "Usuário não encontrado" });
        return;
      }

      // Deletar usuário
      await prisma.user.delete({
        where: { id },
      });

      logAuth({
        action: "delete_user_success",
        username: existingUser.name,
        success: true,
        ip: clientIP,
        metadata: { userId: existingUser.id },
      });

      logger.info("Usuário deletado com sucesso", {
        userId: existingUser.id,
        name: existingUser.name,
        ip: clientIP,
      });

      res.json({ message: "Usuário deletado com sucesso" });
    } catch (error) {
      logger.error("Erro ao deletar usuário", {
        error: error instanceof Error ? error.message : "Erro desconhecido",
        userId: id,
        ip: clientIP,
      });

      res.status(500).json({ error: "Erro interno do servidor" });
    }
  }

  /**
   * Desbloquear usuário
   */
  static async unlockUser(req: Request, res: Response): Promise<void> {
    const clientIP = req.ip || req.connection.remoteAddress || "unknown";
    const { id } = req.params;

    try {
      if (!id || !validateId(id)) {
        res.status(400).json({ error: "ID inválido" });
        return;
      }

      const user = await prisma.user.update({
        where: { id },
        data: {
          loginAttempts: 0,
          lockedUntil: null,
        },
        select: {
          id: true,
          name: true,
          isActive: true,
        },
      });

      logAuth({
        action: "unlock_user_success",
        username: user.name,
        success: true,
        ip: clientIP,
        metadata: { userId: user.id },
      });

      logger.info("Usuário desbloqueado com sucesso", {
        userId: user.id,
        name: user.name,
        ip: clientIP,
      });

      res.json({ message: "Usuário desbloqueado com sucesso" });
    } catch (error) {
      logger.error("Erro ao desbloquear usuário", {
        error: error instanceof Error ? error.message : "Erro desconhecido",
        userId: id,
        ip: clientIP,
      });

      res.status(500).json({ error: "Erro interno do servidor" });
    }
  }

  /**
   * Obter estatísticas de usuários
   */
  static async getUserStats(req: Request, res: Response): Promise<void> {
    try {
      const [total, active, locked, expired] = await Promise.all([
        prisma.user.count(),
        prisma.user.count({ where: { isActive: true } }),
        prisma.user.count({
          where: {
            lockedUntil: { gt: new Date() },
          },
        }),
        prisma.user.count({
          where: {
            expiresAt: { lt: new Date() },
          },
        }),
      ]);

      const recentLogins = await prisma.user.count({
        where: {
          lastLoginAt: {
            gte: new Date(Date.now() - 24 * 60 * 60 * 1000), // últimas 24h
          },
        },
      });

      res.json({
        stats: {
          total,
          active,
          inactive: total - active,
          locked,
          expired,
          recentLogins,
        },
      });
    } catch (error) {
      logger.error("Erro ao obter estatísticas de usuários", {
        error: error instanceof Error ? error.message : "Erro desconhecido",
      });

      res.status(500).json({ error: "Erro interno do servidor" });
    }
  }
}
