import express from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { PrismaClient } from "@prisma/client";
import { logger, requestLogger, logStream } from "./utils/logger";
import { authenticateRTMP, AuthenticatedRequest } from "./middleware/auth";
import { UserController } from "./controllers/userController";

// Configuração de ambiente
const PORT = process.env.PORT || 8080;
const NODE_ENV = process.env.NODE_ENV || "development";

// Inicializar Prisma
const prisma = new PrismaClient({
  log:
    NODE_ENV === "development"
      ? ["query", "info", "warn", "error"]
      : ["warn", "error"],
});

// Criar aplicação Express
const app = express();

// ============================================================================
// MIDDLEWARES DE SEGURANÇA
// ============================================================================

// Helmet para headers de segurança
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        scriptSrc: ["'self'"],
        imgSrc: ["'self'", "data:"],
        connectSrc: ["'self'"],
        fontSrc: ["'self'"],
        objectSrc: ["'none'"],
        mediaSrc: ["'self'"],
        frameSrc: ["'none'"],
      },
    },
    crossOriginEmbedderPolicy: false,
  })
);

// Rate limiting geral
const generalLimiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || "900000"), // 15 minutos
  max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || "100"),
  message: {
    error: "Muitas requisições. Tente novamente em alguns minutos.",
    retryAfter: "15 minutos",
  },
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    logger.warn("Rate limit excedido", {
      ip: req.ip,
      userAgent: req.get("User-Agent"),
      url: req.url,
    });
    res.status(429).json({
      error: "Muitas requisições. Tente novamente em alguns minutos.",
      retryAfter: "15 minutos",
    });
  },
});

// Rate limiting específico para autenticação
const authLimiter = rateLimit({
  windowMs: parseInt(process.env.AUTH_RATE_LIMIT_WINDOW_MS || "900000"), // 15 minutos
  max: parseInt(process.env.AUTH_RATE_LIMIT_MAX_REQUESTS || "5"),
  message: {
    error: "Muitas tentativas de autenticação. Tente novamente em 15 minutos.",
    retryAfter: "15 minutos",
  },
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  handler: (req, res) => {
    logger.warn("Rate limit de autenticação excedido", {
      ip: req.ip,
      userAgent: req.get("User-Agent"),
      body: req.body,
    });
    res.status(429).json({
      error:
        "Muitas tentativas de autenticação. Tente novamente em 15 minutos.",
      retryAfter: "15 minutos",
    });
  },
});

// Aplicar rate limiting
app.use(generalLimiter);

// Middlewares básicos
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));

// Logger de requisições
app.use(requestLogger);

// Trust proxy (importante para obter IP real em produção)
app.set("trust proxy", 1);

// ============================================================================
// ROTAS DE SAÚDE E MONITORAMENTO
// ============================================================================

// Health check simples
app.get("/health", (req, res) => {
  res.json({
    status: "OK",
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    environment: NODE_ENV,
  });
});

// Status detalhado do sistema
app.get("/status", async (req, res) => {
  try {
    // Testar conexão com banco de dados
    await prisma.$queryRaw`SELECT 1`;

    const stats = {
      status: "healthy",
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      environment: NODE_ENV,
      database: "connected",
      memory: {
        used: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
        total: Math.round(process.memoryUsage().heapTotal / 1024 / 1024),
      },
      version: process.env.npm_package_version || "1.0.0",
    };

    res.json(stats);
  } catch (error) {
    logger.error("Erro no health check", { error });
    res.status(503).json({
      status: "unhealthy",
      timestamp: new Date().toISOString(),
      error: "Database connection failed",
    });
  }
});

// ============================================================================
// ROTA PRINCIPAL DE AUTENTICAÇÃO RTMP
// ============================================================================

// Endpoint para autenticação RTMP (usado pelo Nginx)
app.post(
  "/on_publish",
  authLimiter,
  authenticateRTMP,
  async (req: AuthenticatedRequest, res) => {
    try {
      const { user } = req;
      const streamName = req.body.name || req.query.name || "unknown";
      const clientIP = req.ip || req.connection.remoteAddress || "unknown";

      // Registrar início da sessão de streaming
      const session = await prisma.streamSession.create({
        data: {
          userId: user?.id,
          streamName,
          startedAt: new Date(),
          isActive: true,
        },
      });

      logStream({
        action: "publish_started",
        streamName,
        username: user?.name,
        metadata: {
          sessionId: session.id,
          ip: clientIP,
        },
      });

      logger.info("Stream publicado com sucesso", {
        streamName,
        username: user?.name,
        sessionId: session.id,
        ip: clientIP,
      });

      // Resposta para o Nginx RTMP
      res.status(200).send("OK");
    } catch (error) {
      logger.error("Erro ao processar publicação de stream", {
        error: error instanceof Error ? error.message : "Erro desconhecido",
        user: req.user,
        body: req.body,
      });

      res.status(500).send("Internal Server Error");
    }
  }
);

// Endpoint para finalização de stream (usado pelo Nginx)
app.post("/on_publish_done", async (req, res) => {
  try {
    const streamName = req.body.name || req.query.name;
    const clientIP = req.ip || req.connection.remoteAddress || "unknown";

    if (streamName) {
      // Finalizar sessões ativas para este stream
      const sessions = await prisma.streamSession.updateMany({
        where: {
          streamName,
          isActive: true,
        },
        data: {
          endedAt: new Date(),
          isActive: false,
        },
      });

      logStream({
        action: "publish_ended",
        streamName,
        metadata: {
          sessionsEnded: sessions.count,
          ip: clientIP,
        },
      });

      logger.info("Stream finalizado", {
        streamName,
        sessionsEnded: sessions.count,
        ip: clientIP,
      });
    }

    res.status(200).send("OK");
  } catch (error) {
    logger.error("Erro ao finalizar stream", {
      error: error instanceof Error ? error.message : "Erro desconhecido",
      body: req.body,
    });

    res.status(500).send("Internal Server Error");
  }
});

// ============================================================================
// ROTAS DE GERENCIAMENTO DE USUÁRIOS (API REST)
// ============================================================================

const apiRouter = express.Router();

// Aplicar rate limiting específico para API
apiRouter.use(
  rateLimit({
    windowMs: 60000, // 1 minuto
    max: 30,
    message: { error: "Muitas requisições para a API" },
  })
);

// Rotas de usuários
apiRouter.post("/users", UserController.createUser);
apiRouter.get("/users", UserController.listUsers);
apiRouter.get("/users/stats", UserController.getUserStats);
apiRouter.get("/users/:id", UserController.getUserById);
apiRouter.put("/users/:id", UserController.updateUser);
apiRouter.delete("/users/:id", UserController.deleteUser);
apiRouter.post("/users/:id/unlock", UserController.unlockUser);

// Rota para listar sessões de streaming
apiRouter.get("/sessions", async (req, res) => {
  try {
    const { active, page = 1, limit = 10 } = req.query;
    const pageNum = Math.max(1, parseInt(page as string) || 1);
    const limitNum = Math.min(
      100,
      Math.max(1, parseInt(limit as string) || 10)
    );
    const skip = (pageNum - 1) * limitNum;

    const where: any = {};
    if (active !== undefined) {
      where.isActive = active === "true";
    }

    const [sessions, total] = await Promise.all([
      prisma.streamSession.findMany({
        where,
        include: {
          user: {
            select: {
              id: true,
              name: true,
            },
          },
        },
        orderBy: { startedAt: "desc" },
        skip,
        take: limitNum,
      }),
      prisma.streamSession.count({ where }),
    ]);

    const totalPages = Math.ceil(total / limitNum);

    res.json({
      sessions,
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
    logger.error("Erro ao listar sessões", { error });
    res.status(500).json({ error: "Erro interno do servidor" });
  }
});

// Montar rotas da API
app.use("/api", apiRouter);

// ============================================================================
// MIDDLEWARE DE TRATAMENTO DE ERROS
// ============================================================================

// Handler para rotas não encontradas
app.use("*", (req, res) => {
  logger.warn("Rota não encontrada", {
    method: req.method,
    url: req.url,
    ip: req.ip,
  });

  res.status(404).json({
    error: "Rota não encontrada",
    method: req.method,
    path: req.url,
  });
});

// Handler global de erros
app.use(
  (
    err: any,
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    logger.error("Erro não tratado", {
      error: err.message,
      stack: err.stack,
      url: req.url,
      method: req.method,
      ip: req.ip,
    });

    res.status(500).json({
      error: "Erro interno do servidor",
      ...(NODE_ENV === "development" && { details: err.message }),
    });
  }
);

// ============================================================================
// INICIALIZAÇÃO DO SERVIDOR
// ============================================================================

// Função para inicializar o banco de dados
async function initializeDatabase() {
  try {
    await prisma.$connect();
    logger.info("Conexão com banco de dados estabelecida");

    // Verificar se há usuários no sistema
    const userCount = await prisma.user.count();
    if (userCount === 0) {
      logger.warn(
        "Nenhum usuário encontrado no sistema. Use o CLI para criar usuários."
      );
    } else {
      logger.info(`Sistema inicializado com ${userCount} usuário(s)`);
    }
  } catch (error) {
    logger.error("Erro ao conectar com banco de dados", { error });
    process.exit(1);
  }
}

// Função para limpeza de sessões antigas
async function cleanupOldSessions() {
  try {
    const maxDurationHours = parseInt(
      process.env.MAX_STREAM_DURATION_HOURS || "24"
    );

    // Se MAX_STREAM_DURATION_HOURS for 0, não há limite de duração
    if (maxDurationHours === 0) {
      logger.info(
        "Limpeza de sessões desabilitada (MAX_STREAM_DURATION_HOURS=0)"
      );
      return;
    }

    const maxAge = maxDurationHours * 60 * 60 * 1000;
    const cutoff = new Date(Date.now() - maxAge);

    const result = await prisma.streamSession.updateMany({
      where: {
        startedAt: { lt: cutoff },
        isActive: true,
      },
      data: {
        endedAt: new Date(),
        isActive: false,
      },
    });

    if (result.count > 0) {
      logger.info(
        `Limpeza automática: ${result.count} sessão(ões) antiga(s) finalizada(s)`
      );
    }
  } catch (error) {
    logger.error("Erro na limpeza de sessões antigas", { error });
  }
}

// Função principal
async function startServer() {
  try {
    // Inicializar banco de dados
    await initializeDatabase();

    // Configurar limpeza automática de sessões
    const cleanupInterval =
      parseInt(process.env.CLEANUP_INTERVAL_MINUTES || "30") * 60 * 1000;
    setInterval(cleanupOldSessions, cleanupInterval);

    // Iniciar servidor
    const server = app.listen(PORT, () => {
      logger.info(`🚀 Servidor RTMP Auth rodando na porta ${PORT}`);
      logger.info(`📊 Ambiente: ${NODE_ENV}`);
      logger.info(`🔒 Rate limiting ativo`);
      logger.info(`📝 Logs sendo salvos em: logs/`);

      if (NODE_ENV === "development") {
        logger.info(`🔧 API disponível em: http://localhost:${PORT}/api`);
        logger.info(`❤️  Health check: http://localhost:${PORT}/health`);
      }
    });

    // Graceful shutdown
    process.on("SIGTERM", async () => {
      logger.info("Recebido SIGTERM, iniciando shutdown graceful...");

      server.close(async () => {
        logger.info("Servidor HTTP fechado");

        try {
          await prisma.$disconnect();
          logger.info("Conexão com banco de dados fechada");
        } catch (error) {
          logger.error("Erro ao fechar conexão com banco", { error });
        }

        process.exit(0);
      });
    });

    process.on("SIGINT", async () => {
      logger.info("Recebido SIGINT, iniciando shutdown graceful...");

      server.close(async () => {
        logger.info("Servidor HTTP fechado");

        try {
          await prisma.$disconnect();
          logger.info("Conexão com banco de dados fechada");
        } catch (error) {
          logger.error("Erro ao fechar conexão com banco", { error });
        }

        process.exit(0);
      });
    });
  } catch (error) {
    logger.error("Erro ao iniciar servidor", { error });
    process.exit(1);
  }
}

// Iniciar servidor se este arquivo for executado diretamente
if (require.main === module) {
  startServer();
}

export default app;
export { prisma };
