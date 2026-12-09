const { getDefaultConfig } = require('expo/metro-config');

/**
 * 显式锁定 Metro 监听范围为 mobile/ 子包自身，避免在 Monorepo 根目录无独立 node_modules 时触发 ENOENT 报错
 */
const config = getDefaultConfig(__dirname);
config.projectRoot = __dirname;
config.watchFolders = [__dirname];

module.exports = config;
