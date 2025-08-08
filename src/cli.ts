#!/usr/bin/env node

import { PrismaClient } from "@prisma/client";
import bcrypt from "bcrypt";
import {
  validateCreateUser,
  validateUpdateUser,
  generateStreamKey,
  sanitizeInput,
} from "./utils/validation";
import { logger } from "./utils/logger";

const prisma = new PrismaClient();
const BCRYPT_ROUNDS = parseInt(process.env.BCRYPT_ROUNDS || "12");

/**
 * Interface de linha de comando para gerenciamento de usuários
 */
class UserCLI {
  /**
   * Exibe ajuda do CLI
   */
  static showHelp(): void {
    console.log(`
🔐 RTMP Auth CLI - Sistema de Gerenciamento de Usuários
`);
    console.log("Comandos disponíveis:\n");
    console.log("  create <nome> [opções]     Criar novo usuário");
    console.log("  list [opções]              Listar usuários");
    console.log("  show <id|nome>             Mostrar detalhes do usuário");
    console.log("  update <id|nome> [opções]  Atualizar usuário");
    console.log("  delete <id|nome>           Deletar usuário");
    console.log("  unlock <id|nome>           Desbloquear usuário");
    console.log("  generate-key [prefixo]     Gerar chave de stream");
    console.log("  stats                      Mostrar estatísticas");
    console.log("  cleanup                    Limpar sessões antigas");
    console.log("  help                       Mostrar esta ajuda\n");

    console.log("Opções para create:");
    console.log(
      "  --key <chave>              Chave personalizada (padrão: gerada automaticamente)"
    );
    console.log("  --description <desc>       Descrição do usuário");
    console.log("  --expires <data>           Data de expiração (YYYY-MM-DD)");
    console.log("  --metadata <json>          Metadados em formato JSON\n");

    console.log("Opções para update:");
    console.log("  --name <novo-nome>         Novo nome");
    console.log("  --key <nova-chave>         Nova chave");
    console.log("  --description <desc>       Nova descrição");
    console.log("  --active <true|false>      Status ativo");
    console.log(
      "  --expires <data>           Data de expiração (YYYY-MM-DD ou null)"
    );
    console.log("  --metadata <json>          Metadados em formato JSON\n");

    console.log("Opções para list:");
    console.log("  --active <true|false>      Filtrar por status ativo");
    console.log("  --search <termo>           Buscar por nome ou descrição");
    console.log(
      "  --limit <número>           Limite de resultados (padrão: 10)"
    );
    console.log("  --page <número>            Página (padrão: 1)\n");

    console.log("Exemplos:");
    console.log(
      '  npm run cli create hypegg --description "Usuário principal"'
    );
    console.log("  npm run cli create streamer --key sk_custom_2025_ABC123");
    console.log("  npm run cli list --active true --limit 20");
    console.log('  npm run cli update hypegg --description "Nova descrição"');
    console.log("  npm run cli show hypegg");
    console.log("  npm run cli generate-key mystream\n");
  }

  /**
   * Criar novo usuário
   */
  static async createUser(name: string, options: any): Promise<void> {
    try {
      // Gerar chave se não fornecida
      const key = options.key || generateStreamKey(name);

      // Preparar dados
      const userData = {
        name,
        key,
        description: options.description,
        expiresAt: options.expires ? new Date(options.expires) : undefined,
        metadata: options.metadata ? JSON.parse(options.metadata) : undefined,
      };

      // Validar dados
      const validation = validateCreateUser(userData);
      if (!validation.isValid) {
        console.error("❌ Dados inválidos:");
        validation.errors.forEach((error) => console.error(`   ${error}`));
        process.exit(1);
      }

      // Verificar se usuário já existe
      const existingUser = await prisma.user.findFirst({
        where: {
          OR: [{ name: name }, { key: key }],
        },
      });

      if (existingUser) {
        const conflict = existingUser.name === name ? "nome" : "chave";
        console.error(`❌ Erro: Usuário com este ${conflict} já existe`);
        process.exit(1);
      }

      // Hash da chave
      const keyHash = await bcrypt.hash(key, BCRYPT_ROUNDS);

      // Criar usuário
      const user = await prisma.user.create({
        data: {
          name,
          key,
          keyHash,
          description: userData.description
            ? sanitizeInput(userData.description)
            : null,
          expiresAt: userData.expiresAt,
          metadata: userData.metadata
            ? JSON.stringify(userData.metadata)
            : null,
        },
      });

      console.log("✅ Usuário criado com sucesso!");
      console.log(`   ID: ${user.id}`);
      console.log(`   Nome: ${user.name}`);
      console.log(`   Chave: ${user.key}`);
      if (user.description) console.log(`   Descrição: ${user.description}`);
      if (user.expiresAt)
        console.log(
          `   Expira em: ${user.expiresAt.toISOString().split("T")[0]}`
        );
      console.log(`   Criado em: ${user.createdAt.toISOString()}`);

      logger.info("Usuário criado via CLI", {
        userId: user.id,
        name: user.name,
        createdBy: "CLI",
      });
    } catch (error) {
      console.error(
        "❌ Erro ao criar usuário:",
        error instanceof Error ? error.message : error
      );
      process.exit(1);
    }
  }

  /**
   * Listar usuários
   */
  static async listUsers(options: any): Promise<void> {
    try {
      const page = parseInt(options.page) || 1;
      const limit = Math.min(100, parseInt(options.limit) || 10);
      const skip = (page - 1) * limit;

      // Construir filtros
      const where: any = {};

      if (options.active !== undefined) {
        where.isActive = options.active === "true";
      }

      if (options.search) {
        const searchTerm = sanitizeInput(options.search);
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
            lastLoginAt: true,
            expiresAt: true,
            loginAttempts: true,
            lockedUntil: true,
          },
          orderBy: { createdAt: "desc" },
          skip,
          take: limit,
        }),
        prisma.user.count({ where }),
      ]);

      if (users.length === 0) {
        console.log("📭 Nenhum usuário encontrado");
        return;
      }

      console.log(`\n👥 Usuários (${users.length}/${total})\n`);

      users.forEach((user, index) => {
        const status = user.isActive ? "🟢" : "🔴";
        const locked =
          user.lockedUntil && user.lockedUntil > new Date() ? "🔒" : "";
        const expired =
          user.expiresAt && user.expiresAt < new Date() ? "⏰" : "";

        console.log(`${index + 1}. ${status} ${user.name} ${locked}${expired}`);
        console.log(`   ID: ${user.id}`);
        console.log(`   Chave: ${user.key}`);
        if (user.description) console.log(`   Descrição: ${user.description}`);
        console.log(`   Criado: ${user.createdAt.toISOString().split("T")[0]}`);
        if (user.lastLoginAt) {
          console.log(`   Último login: ${user.lastLoginAt.toISOString()}`);
        }
        if (user.expiresAt) {
          console.log(
            `   Expira: ${user.expiresAt.toISOString().split("T")[0]}`
          );
        }
        if (user.loginAttempts > 0) {
          console.log(`   Tentativas de login: ${user.loginAttempts}`);
        }
        if (user.lockedUntil && user.lockedUntil > new Date()) {
          console.log(`   Bloqueado até: ${user.lockedUntil.toISOString()}`);
        }
        console.log("");
      });

      const totalPages = Math.ceil(total / limit);
      if (totalPages > 1) {
        console.log(`📄 Página ${page}/${totalPages}`);
        if (page < totalPages) {
          console.log(`   Use --page ${page + 1} para próxima página`);
        }
      }
    } catch (error) {
      console.error(
        "❌ Erro ao listar usuários:",
        error instanceof Error ? error.message : error
      );
      process.exit(1);
    }
  }

  /**
   * Mostrar detalhes de um usuário
   */
  static async showUser(identifier: string): Promise<void> {
    try {
      // Buscar por ID ou nome
      const user = await prisma.user.findFirst({
        where: {
          OR: [{ id: identifier }, { name: identifier }],
        },
        include: {
          _count: {
            select: {
              streamSessions: true,
            },
          },
        },
      });

      if (!user) {
        console.error("❌ Usuário não encontrado");
        process.exit(1);
      }

      const status = user.isActive ? "🟢 Ativo" : "🔴 Inativo";
      const locked =
        user.lockedUntil && user.lockedUntil > new Date() ? "🔒 Bloqueado" : "";
      const expired =
        user.expiresAt && user.expiresAt < new Date() ? "⏰ Expirado" : "";

      console.log(`\n👤 Detalhes do Usuário\n`);
      console.log(`ID: ${user.id}`);
      console.log(`Nome: ${user.name}`);
      console.log(`Chave: ${user.key}`);
      console.log(`Status: ${status} ${locked} ${expired}`);
      if (user.description) console.log(`Descrição: ${user.description}`);
      console.log(`Criado em: ${user.createdAt.toISOString()}`);
      console.log(`Atualizado em: ${user.updatedAt.toISOString()}`);

      if (user.lastLoginAt) {
        console.log(`Último login: ${user.lastLoginAt.toISOString()}`);
      } else {
        console.log("Último login: Nunca");
      }

      if (user.expiresAt) {
        console.log(`Expira em: ${user.expiresAt.toISOString().split("T")[0]}`);
      }

      if (user.loginAttempts > 0) {
        console.log(`Tentativas de login falhadas: ${user.loginAttempts}`);
      }

      if (user.lockedUntil && user.lockedUntil > new Date()) {
        console.log(`Bloqueado até: ${user.lockedUntil.toISOString()}`);
      }

      console.log(`Sessões de streaming: ${user._count.streamSessions}`);

      if (user.metadata) {
        console.log(`Metadados: ${user.metadata}`);
      }
    } catch (error) {
      console.error(
        "❌ Erro ao buscar usuário:",
        error instanceof Error ? error.message : error
      );
      process.exit(1);
    }
  }

  /**
   * Atualizar usuário
   */
  static async updateUser(identifier: string, options: any): Promise<void> {
    try {
      // Buscar usuário
      const existingUser = await prisma.user.findFirst({
        where: {
          OR: [{ id: identifier }, { name: identifier }],
        },
      });

      if (!existingUser) {
        console.error("❌ Usuário não encontrado");
        process.exit(1);
      }

      // Preparar dados para atualização
      const updateData: any = {};

      if (options.name) updateData.name = options.name;
      if (options.key) updateData.key = options.key;
      if (options.description !== undefined)
        updateData.description = options.description;
      if (options.active !== undefined)
        updateData.isActive = options.active === "true";
      if (options.expires !== undefined) {
        updateData.expiresAt =
          options.expires === "null" ? null : new Date(options.expires);
      }
      if (options.metadata !== undefined) {
        updateData.metadata =
          options.metadata === "null" ? null : JSON.parse(options.metadata);
      }

      // Validar dados
      const validation = validateUpdateUser(updateData);
      if (!validation.isValid) {
        console.error("❌ Dados inválidos:");
        validation.errors.forEach((error) => console.error(`   ${error}`));
        process.exit(1);
      }

      // Verificar conflitos
      if (updateData.name || updateData.key) {
        const conflicts = await prisma.user.findFirst({
          where: {
            AND: [
              { id: { not: existingUser.id } },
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
          console.error(
            `❌ Erro: Já existe outro usuário com este ${conflictField}`
          );
          process.exit(1);
        }
      }

      // Preparar dados finais
      const finalData: any = {};

      if (updateData.name) finalData.name = updateData.name;
      if (updateData.isActive !== undefined)
        finalData.isActive = updateData.isActive;
      if (updateData.description !== undefined) {
        finalData.description = updateData.description
          ? sanitizeInput(updateData.description)
          : null;
      }
      if (updateData.expiresAt !== undefined)
        finalData.expiresAt = updateData.expiresAt;
      if (updateData.metadata !== undefined) {
        finalData.metadata = updateData.metadata
          ? JSON.stringify(updateData.metadata)
          : null;
      }

      // Hash da nova chave se fornecida
      if (updateData.key) {
        finalData.key = updateData.key;
        finalData.keyHash = await bcrypt.hash(updateData.key, BCRYPT_ROUNDS);
        finalData.loginAttempts = 0;
        finalData.lockedUntil = null;
      }

      // Atualizar usuário
      const updatedUser = await prisma.user.update({
        where: { id: existingUser.id },
        data: finalData,
      });

      console.log("✅ Usuário atualizado com sucesso!");
      console.log(`   ID: ${updatedUser.id}`);
      console.log(`   Nome: ${updatedUser.name}`);
      console.log(`   Chave: ${updatedUser.key}`);
      console.log(`   Status: ${updatedUser.isActive ? "Ativo" : "Inativo"}`);
      if (updatedUser.description)
        console.log(`   Descrição: ${updatedUser.description}`);
      console.log(`   Atualizado em: ${updatedUser.updatedAt.toISOString()}`);

      logger.info("Usuário atualizado via CLI", {
        userId: updatedUser.id,
        name: updatedUser.name,
        updatedFields: Object.keys(finalData),
        updatedBy: "CLI",
      });
    } catch (error) {
      console.error(
        "❌ Erro ao atualizar usuário:",
        error instanceof Error ? error.message : error
      );
      process.exit(1);
    }
  }

  /**
   * Deletar usuário
   */
  static async deleteUser(identifier: string): Promise<void> {
    try {
      // Buscar usuário
      const user = await prisma.user.findFirst({
        where: {
          OR: [{ id: identifier }, { name: identifier }],
        },
      });

      if (!user) {
        console.error("❌ Usuário não encontrado");
        process.exit(1);
      }

      // Confirmar exclusão
      console.log(
        `⚠️  Tem certeza que deseja deletar o usuário "${user.name}"? (y/N)`
      );

      // Em ambiente não interativo, pular confirmação
      if (process.env.CLI_FORCE !== "true") {
        const readline = require("readline");
        const rl = readline.createInterface({
          input: process.stdin,
          output: process.stdout,
        });

        try {
          const answer = await new Promise<string>((resolve) => {
            rl.question("", (answer: string) => {
              resolve(answer);
            });
          });

          if (answer.toLowerCase() !== "y" && answer.toLowerCase() !== "yes") {
            console.log("❌ Operação cancelada");
            return;
          }
        } finally {
          rl.close();
        }
      }

      // Deletar usuário
      await prisma.user.delete({
        where: { id: user.id },
      });

      console.log("✅ Usuário deletado com sucesso!");

      logger.info("Usuário deletado via CLI", {
        userId: user.id,
        name: user.name,
        deletedBy: "CLI",
      });
    } catch (error) {
      console.error(
        "❌ Erro ao deletar usuário:",
        error instanceof Error ? error.message : error
      );
      process.exit(1);
    }
  }

  /**
   * Desbloquear usuário
   */
  static async unlockUser(identifier: string): Promise<void> {
    try {
      // Buscar usuário
      const user = await prisma.user.findFirst({
        where: {
          OR: [{ id: identifier }, { name: identifier }],
        },
      });

      if (!user) {
        console.error("❌ Usuário não encontrado");
        process.exit(1);
      }

      // Desbloquear
      const updatedUser = await prisma.user.update({
        where: { id: user.id },
        data: {
          loginAttempts: 0,
          lockedUntil: null,
        },
      });

      console.log("✅ Usuário desbloqueado com sucesso!");
      console.log(`   Nome: ${updatedUser.name}`);

      logger.info("Usuário desbloqueado via CLI", {
        userId: updatedUser.id,
        name: updatedUser.name,
        unblockedBy: "CLI",
      });
    } catch (error) {
      console.error(
        "❌ Erro ao desbloquear usuário:",
        error instanceof Error ? error.message : error
      );
      process.exit(1);
    }
  }

  /**
   * Gerar chave de stream
   */
  static generateKey(prefix?: string): void {
    const key = generateStreamKey(prefix);
    console.log("🔑 Chave gerada:");
    console.log(`   ${key}`);
    console.log("\n💡 Use esta chave ao criar um usuário com --key");
  }

  /**
   * Mostrar estatísticas
   */
  static async showStats(): Promise<void> {
    try {
      const [total, active, locked, expired, recentLogins, activeSessions] =
        await Promise.all([
          prisma.user.count(),
          prisma.user.count({ where: { isActive: true } }),
          prisma.user.count({ where: { lockedUntil: { gt: new Date() } } }),
          prisma.user.count({ where: { expiresAt: { lt: new Date() } } }),
          prisma.user.count({
            where: {
              lastLoginAt: {
                gte: new Date(Date.now() - 24 * 60 * 60 * 1000),
              },
            },
          }),
          prisma.streamSession.count({ where: { isActive: true } }),
        ]);

      console.log("\n📊 Estatísticas do Sistema\n");
      console.log(`👥 Total de usuários: ${total}`);
      console.log(`🟢 Usuários ativos: ${active}`);
      console.log(`🔴 Usuários inativos: ${total - active}`);
      console.log(`🔒 Usuários bloqueados: ${locked}`);
      console.log(`⏰ Usuários expirados: ${expired}`);
      console.log(`🔄 Logins nas últimas 24h: ${recentLogins}`);
      console.log(`📺 Sessões de streaming ativas: ${activeSessions}`);
    } catch (error) {
      console.error(
        "❌ Erro ao obter estatísticas:",
        error instanceof Error ? error.message : error
      );
      process.exit(1);
    }
  }

  /**
   * Limpar sessões antigas
   */
  static async cleanup(): Promise<void> {
    try {
      const maxDurationHours = parseInt(
        process.env.MAX_STREAM_DURATION_HOURS || "24"
      );

      // Se MAX_STREAM_DURATION_HOURS for 0, não há limite de duração
      if (maxDurationHours === 0) {
        console.log(
          "⚠️  Limpeza de sessões desabilitada (MAX_STREAM_DURATION_HOURS=0)"
        );
        console.log("   Não há limite de duração para as sessões de streaming");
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

      console.log(
        `✅ Limpeza concluída: ${result.count} sessão(ões) antiga(s) finalizada(s)`
      );
      console.log(`   Limite de duração: ${maxDurationHours} horas`);

      logger.info("Limpeza manual executada via CLI", {
        sessionsCleanedUp: result.count,
        executedBy: "CLI",
      });
    } catch (error) {
      console.error(
        "❌ Erro na limpeza:",
        error instanceof Error ? error.message : error
      );
      process.exit(1);
    }
  }
}

// ============================================================================
// PROCESSAMENTO DE ARGUMENTOS DA LINHA DE COMANDO
// ============================================================================

async function main() {
  const args = process.argv.slice(2);

  if (args.length === 0 || args[0] === "help") {
    UserCLI.showHelp();
    process.exit(0);
  }

  const command = args[0];
  const options: any = {};

  // Processar argumentos
  for (let i = 1; i < args.length; i++) {
    const arg = args[i];

    if (arg && arg.startsWith("--")) {
      const key = arg.substring(2);
      const value = args[i + 1];

      if (value && !value.startsWith("--")) {
        options[key] = value;
        i++; // Pular o próximo argumento (valor)
      } else {
        options[key] = true;
      }
    } else if (!options.target) {
      options.target = arg;
    }
  }

  try {
    await prisma.$connect();

    switch (command) {
      case "create":
        if (!options.target) {
          console.error("❌ Nome do usuário é obrigatório");
          console.log("   Uso: npm run cli create <nome> [opções]");
          process.exit(1);
        }
        await UserCLI.createUser(options.target, options);
        break;

      case "list":
        await UserCLI.listUsers(options);
        break;

      case "show":
        if (!options.target) {
          console.error("❌ ID ou nome do usuário é obrigatório");
          console.log("   Uso: npm run cli show <id|nome>");
          process.exit(1);
        }
        await UserCLI.showUser(options.target);
        break;

      case "update":
        if (!options.target) {
          console.error("❌ ID ou nome do usuário é obrigatório");
          console.log("   Uso: npm run cli update <id|nome> [opções]");
          process.exit(1);
        }
        await UserCLI.updateUser(options.target, options);
        break;

      case "delete":
        if (!options.target) {
          console.error("❌ ID ou nome do usuário é obrigatório");
          console.log("   Uso: npm run cli delete <id|nome>");
          process.exit(1);
        }
        await UserCLI.deleteUser(options.target);
        break;

      case "unlock":
        if (!options.target) {
          console.error("❌ ID ou nome do usuário é obrigatório");
          console.log("   Uso: npm run cli unlock <id|nome>");
          process.exit(1);
        }
        await UserCLI.unlockUser(options.target);
        break;

      case "generate-key":
        UserCLI.generateKey(options.target);
        break;

      case "stats":
        await UserCLI.showStats();
        break;

      case "cleanup":
        await UserCLI.cleanup();
        break;

      default:
        console.error(`❌ Comando desconhecido: ${command}`);
        console.log('   Use "npm run cli help" para ver comandos disponíveis');
        process.exit(1);
    }

    // Garantir que o processo termine após executar o comando
    process.exit(0);
  } catch (error) {
    console.error("❌ Erro:", error instanceof Error ? error.message : error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

// Executar CLI se este arquivo for chamado diretamente
if (require.main === module) {
  main();
}
