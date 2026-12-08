const { withAndroidManifest } = require('expo/config-plugins');

/**
 * 允许 Android Release APK 访问内网/自建 HTTP 服务（usesCleartextTraffic="true"），方便真机联调与私有化部署
 */
module.exports = function withCleartextTraffic(config) {
  return withAndroidManifest(config, (modConfig) => {
    const mainApplication = modConfig.modResults.manifest.application?.[0];
    if (mainApplication) {
      mainApplication.$['android:usesCleartextTraffic'] = 'true';
    }
    return modConfig;
  });
};
