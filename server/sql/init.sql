-- 情侣双人记账系统初始化建库脚本 (MySQL 8.0+)
-- 表结构可由 NestJS TypeORM (DB_SYNCHRONIZE=true) 自动同步创建，也可在此基础上导出正式迁移脚本

CREATE DATABASE IF NOT EXISTS `couple_ledger`
  DEFAULT CHARACTER SET utf8mb4
  DEFAULT COLLATE utf8mb4_unicode_ci;

USE `couple_ledger`;
