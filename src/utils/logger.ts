import winston from "winston";
import path from "path";
import fs from "fs";

// Criar diretório de logs se não existir
const logsDir = path.join(process.cwd(), "logs");
if (!fs.existsSync(logsDir)) {
  fs.mkdirSync(logsDir, { recursive: true });
}

// Configuração de níveis de log personalizados
const logLevels = {
  error: 0,
  warn: 1,
  info: 2,
  http: 3,
  debug: 4,
};

// Cores para cada nível de log
const logColors = {
  error: "red",
  warn: "yellow",
  info: "green",
  http: "magenta",
  debug: "blue",
};

// Adicionar cores ao winston
winston.addColors(logColors);

// Formato personalizado para logs
const logFormat = winston.format.combine(
  winston.format.timestamp({ format: "YYYY-MM-DD HH:mm:ss" }),
  winston.format.errors({ stack: true }),
  winston.format.json(),
  winston.format.prettyPrint()
);

// Formato para console (desenvolvimento)
const consoleFormat = winston.format.combine(
  winston.format.timestamp({ format: "HH:mm:ss" }),
  winston.format.colorize({ all: true }),
  winston.format.printf(({ timestamp, level, message, ...meta }) => {
    let log = `${timestamp} [${level}]: ${message}`;

    // Adicionar metadados se existirem
    if (Object.keys(meta).length > 0) {
      log += ` ${JSON.stringify(meta, null, 2)}`;
    }

    return log;
  })
);

// Configuração de transports
const transports: winston.transport[] = [];

// Transport para console (sempre ativo em desenvolvimento)
if (process.env.NODE_ENV !== "production") {
  transports.push(
    new winston.transports.Console({
      level: process.env.LOG_LEVEL || "debug",
      format: consoleFormat,
    })
  );
}

// Transport para arquivo de logs gerais
transports.push(
  new winston.transports.File({
    filename: path.join(logsDir, "app.log"),
    level: process.env.LOG_LEVEL || "info",
    format: logFormat,
    maxsize: 10 * 1024 * 1024, // 10MB
    maxFiles: 5,
    tailable: true,
  })
);

// Transport para arquivo de logs de erro
transports.push(
  new winston.transports.File({
    filename: path.join(logsDir, "error.log"),
    level: "error",
    format: logFormat,
    maxsize: 10 * 1024 * 1024, // 10MB
    maxFiles: 3,
    tailable: true,
  })
);

// Transport para arquivo de logs de autenticação
transports.push(
  new winston.transports.File({
    filename: path.join(logsDir, "auth.log"),
    level: "info",
    format: logFormat,
    maxsize: 5 * 1024 * 1024, // 5MB
    maxFiles: 10,
    tailable: true,
  })
);

// Criar logger principal
export const logger = winston.createLogger({
  levels: logLevels,
  format: logFormat,
  transports,
  exitOnError: false,
  // Capturar exceções não tratadas
  exceptionHandlers: [
    new winston.transports.File({
      filename: path.join(logsDir, "exceptions.log"),
      format: logFormat,
    }),
  ],
  // Capturar rejeições de Promise não tratadas
  rejectionHandlers: [
    new winston.transports.File({
      filename: path.join(logsDir, "rejections.log"),
      format: logFormat,
    }),
  ],
});

// Logger específico para autenticação
export const authLogger = winston.createLogger({
  levels: logLevels,
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.json(),
    winston.format.label({ label: "AUTH" })
  ),
  transports: [
    new winston.transports.File({
      filename: path.join(logsDir, "auth.log"),
      level: "info",
      maxsize: 5 * 1024 * 1024,
      maxFiles: 10,
    }),
  ],
});

// Logger específico para streaming
export const streamLogger = winston.createLogger({
  levels: logLevels,
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.json(),
    winston.format.label({ label: "STREAM" })
  ),
  transports: [
    new winston.transports.File({
      filename: path.join(logsDir, "stream.log"),
      level: "info",
      maxsize: 5 * 1024 * 1024,
      maxFiles: 5,
    }),
  ],
});

// Função para log de requisições HTTP
export const logRequest = (req: any, res: any, responseTime: number) => {
  const logData = {
    method: req.method,
    url: req.url,
    ip: req.ip || req.connection?.remoteAddress,
    userAgent: req.get("User-Agent"),
    statusCode: res.statusCode,
    responseTime: `${responseTime}ms`,
    contentLength: res.get("Content-Length") || 0,
    timestamp: new Date().toISOString(),
  };

  if (res.statusCode >= 400) {
    logger.warn("HTTP Request Error", logData);
  } else {
    logger.http("HTTP Request", logData);
  }
};

// Função para log de autenticação
export const logAuth = (data: {
  action: string;
  username?: string;
  success: boolean;
  ip?: string;
  reason?: string;
  metadata?: any;
}) => {
  const logData = {
    ...data,
    timestamp: new Date().toISOString(),
  };

  if (data.success) {
    authLogger.info(`Auth Success: ${data.action}`, logData);
  } else {
    authLogger.warn(`Auth Failed: ${data.action}`, logData);
  }
};

// Função para log de streaming
export const logStream = (data: {
  action: string;
  streamName?: string;
  username?: string;
  duration?: number;
  metadata?: any;
}) => {
  const logData = {
    ...data,
    timestamp: new Date().toISOString(),
  };

  streamLogger.info(`Stream ${data.action}`, logData);
};

// Função para log de performance
export const logPerformance = (
  operation: string,
  duration: number,
  metadata?: any
) => {
  const logData = {
    operation,
    duration: `${duration}ms`,
    ...metadata,
    timestamp: new Date().toISOString(),
  };

  if (duration > 1000) {
    logger.warn("Slow Operation", logData);
  } else {
    logger.debug("Performance", logData);
  }
};

// Função para log de segurança
export const logSecurity = (event: string, data: any) => {
  const logData = {
    securityEvent: event,
    ...data,
    timestamp: new Date().toISOString(),
  };

  logger.warn("Security Event", logData);
};

// Middleware para capturar logs de requisições Express
export const requestLogger = (req: any, res: any, next: any) => {
  const startTime = Date.now();

  res.on("finish", () => {
    const responseTime = Date.now() - startTime;
    logRequest(req, res, responseTime);
  });

  next();
};

// Função para limpar logs antigos
export const cleanupLogs = () => {
  const maxAge = 30 * 24 * 60 * 60 * 1000; // 30 dias
  const now = Date.now();

  try {
    const files = fs.readdirSync(logsDir);

    files.forEach((file) => {
      const filePath = path.join(logsDir, file);
      const stats = fs.statSync(filePath);

      if (now - stats.mtime.getTime() > maxAge) {
        fs.unlinkSync(filePath);
        logger.info(`Log antigo removido: ${file}`);
      }
    });
  } catch (error) {
    logger.error("Erro ao limpar logs antigos", { error });
  }
};

// Executar limpeza de logs a cada 24 horas
setInterval(cleanupLogs, 24 * 60 * 60 * 1000);

// Exportar logger como padrão
export default logger;
