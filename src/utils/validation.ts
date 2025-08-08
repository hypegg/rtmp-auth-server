import Joi from "joi";

/**
 * Schema de validação para dados de autenticação
 */
const authSchema = Joi.object({
  name: Joi.string().alphanum().min(3).max(30).required().messages({
    "string.alphanum": "Nome deve conter apenas caracteres alfanuméricos",
    "string.min": "Nome deve ter pelo menos 3 caracteres",
    "string.max": "Nome deve ter no máximo 30 caracteres",
    "any.required": "Nome é obrigatório",
  }),

  key: Joi.string()
    .pattern(/^sk_[a-zA-Z0-9_]+$/)
    .min(20)
    .max(100)
    .required()
    .messages({
      "string.pattern.base":
        'Chave deve começar com "sk_" e conter apenas caracteres alfanuméricos e underscore',
      "string.min": "Chave deve ter pelo menos 20 caracteres",
      "string.max": "Chave deve ter no máximo 100 caracteres",
      "any.required": "Chave é obrigatória",
    }),
});

/**
 * Schema de validação para criação de usuário
 */
const createUserSchema = Joi.object({
  name: Joi.string().alphanum().min(3).max(30).required(),

  key: Joi.string()
    .pattern(/^sk_[a-zA-Z0-9_]+$/)
    .min(20)
    .max(100)
    .required(),

  description: Joi.string().max(255).optional(),

  expiresAt: Joi.date().greater("now").optional().messages({
    "date.greater": "Data de expiração deve ser no futuro",
  }),

  metadata: Joi.object().optional(),
});

/**
 * Schema de validação para atualização de usuário
 */
const updateUserSchema = Joi.object({
  name: Joi.string().alphanum().min(3).max(30).optional(),

  key: Joi.string()
    .pattern(/^sk_[a-zA-Z0-9_]+$/)
    .min(20)
    .max(100)
    .optional(),

  description: Joi.string().max(255).allow("").optional(),

  isActive: Joi.boolean().optional(),

  expiresAt: Joi.date().greater("now").allow(null).optional(),

  metadata: Joi.object().allow(null).optional(),
})
  .min(1)
  .messages({
    "object.min": "Pelo menos um campo deve ser fornecido para atualização",
  });

/**
 * Interface para resultado de validação
 */
export interface ValidationResult {
  isValid: boolean;
  errors: string[];
  data?: any;
}

/**
 * Valida dados de autenticação
 */
export function validateAuthInput(data: any): ValidationResult {
  const { error, value } = authSchema.validate(data, { abortEarly: false });

  if (error) {
    return {
      isValid: false,
      errors: error.details.map((detail) => detail.message),
    };
  }

  return {
    isValid: true,
    errors: [],
    data: value,
  };
}

/**
 * Valida dados para criação de usuário
 */
export function validateCreateUser(data: any): ValidationResult {
  const { error, value } = createUserSchema.validate(data, {
    abortEarly: false,
  });

  if (error) {
    return {
      isValid: false,
      errors: error.details.map((detail) => detail.message),
    };
  }

  return {
    isValid: true,
    errors: [],
    data: value,
  };
}

/**
 * Valida dados para atualização de usuário
 */
export function validateUpdateUser(data: any): ValidationResult {
  const { error, value } = updateUserSchema.validate(data, {
    abortEarly: false,
  });

  if (error) {
    return {
      isValid: false,
      errors: error.details.map((detail) => detail.message),
    };
  }

  return {
    isValid: true,
    errors: [],
    data: value,
  };
}

/**
 * Valida se uma string é um ID válido (CUID)
 */
export function validateId(id: string): boolean {
  const cuidPattern = /^c[a-z0-9]{24}$/;
  return cuidPattern.test(id);
}

/**
 * Sanitiza entrada de texto removendo caracteres perigosos
 */
export function sanitizeInput(input: string): string {
  if (typeof input !== "string") {
    return "";
  }

  return input
    .trim()
    .replace(/[<>"'&]/g, "") // Remove caracteres HTML perigosos
    .substring(0, 1000); // Limita tamanho
}

/**
 * Valida formato de chave de stream
 */
export function validateStreamKey(key: string): boolean {
  const streamKeyPattern = /^sk_[a-zA-Z0-9_]{16,96}$/;
  return streamKeyPattern.test(key);
}

/**
 * Gera uma chave de stream segura
 */
export function generateStreamKey(prefix: string = "hypegg"): string {
  const chars =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const year = new Date().getFullYear();
  let result = `sk_${prefix}_${year}_`;

  // Gera 32 caracteres aleatórios
  for (let i = 0; i < 32; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }

  return result;
}

/**
 * Valida endereço IP
 */
export function validateIP(ip: string): boolean {
  const ipv4Pattern =
    /^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;
  const ipv6Pattern = /^(?:[0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}$/;

  return ipv4Pattern.test(ip) || ipv6Pattern.test(ip);
}

/**
 * Valida formato de nome de usuário
 */
export function validateUsername(username: string): ValidationResult {
  if (!username || typeof username !== "string") {
    return {
      isValid: false,
      errors: ["Nome de usuário é obrigatório"],
    };
  }

  if (username.length < 3) {
    return {
      isValid: false,
      errors: ["Nome de usuário deve ter pelo menos 3 caracteres"],
    };
  }

  if (username.length > 30) {
    return {
      isValid: false,
      errors: ["Nome de usuário deve ter no máximo 30 caracteres"],
    };
  }

  if (!/^[a-zA-Z0-9]+$/.test(username)) {
    return {
      isValid: false,
      errors: ["Nome de usuário deve conter apenas caracteres alfanuméricos"],
    };
  }

  // Lista de nomes reservados
  const reservedNames = [
    "admin",
    "root",
    "administrator",
    "system",
    "api",
    "www",
    "mail",
    "email",
    "support",
    "help",
    "info",
    "contact",
    "test",
    "demo",
    "guest",
    "anonymous",
    "null",
    "undefined",
  ];

  if (reservedNames.includes(username.toLowerCase())) {
    return {
      isValid: false,
      errors: ["Nome de usuário não pode ser um nome reservado"],
    };
  }

  return {
    isValid: true,
    errors: [],
    data: username,
  };
}
