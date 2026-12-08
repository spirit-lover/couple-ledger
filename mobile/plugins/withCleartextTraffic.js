const {
  withAndroidManifest,
  withAppBuildGradle,
} = require('expo/config-plugins');

/**
 * Android 原生构建增强插件：
 * 1. 开启 usesCleartextTraffic="true"，允许 Release APK 访问内网/私有化部署的 HTTP 后端服务；
 * 2. 针对 Windows 环境 CMake/Ninja 260 字符 MAX_PATH 限制，自动注入短路径 buildStagingDirectory
 *    与 -DCMAKE_OBJECT_PATH_MAX=180，彻底消除 React Native New Architecture C++ 路径过长编译失败问题。
 */
module.exports = function withCleartextTraffic(config) {
  config = withAndroidManifest(config, (modConfig) => {
    const mainApplication = modConfig.modResults.manifest.application?.[0];
    if (mainApplication) {
      mainApplication.$['android:usesCleartextTraffic'] = 'true';
    }
    return modConfig;
  });

  config = withAppBuildGradle(config, (modConfig) => {
    let contents = modConfig.modResults.contents;

    if (!contents.includes('CMAKE_OBJECT_PATH_MAX')) {
      // 1. 在 defaultConfig 中注入 CMAKE_OBJECT_PATH_MAX=210（需 >= binaryDirLen + 128 下限），令 CMake 自动将超长目标路径 MD5 哈希缩短
      contents = contents.replace(
        /defaultConfig\s*\{/,
        `defaultConfig {
        externalNativeBuild {
            cmake {
                arguments "-DCMAKE_OBJECT_PATH_MAX=210"
            }
        }`,
      );

      // 2. 在 Windows 主机下将 CMake 中间目录重定向至当前磁盘根短路径，规避 ninja Stat 260 字符上限
      contents = contents.replace(
        /android\s*\{/,
        `android {
    if (org.gradle.internal.os.OperatingSystem.current().isWindows()) {
        externalNativeBuild {
            cmake {
                buildStagingDirectory = file("\${rootDir.toPath().root}_cl_cxx")
            }
        }
    }`,
      );
    }

    modConfig.modResults.contents = contents;
    return modConfig;
  });

  return config;
};
