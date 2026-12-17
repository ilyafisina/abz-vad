/**
 * Config-плагин Expo: подпись релизной сборки Android (аналог ручной правки build.gradle из инструкции RuStore).
 *
 * Папка android/ в Expo генерируется командой `expo prebuild`, поэтому править build.gradle руками бессмысленно —
 * правка пропадёт при следующей генерации. Плагин вносит её автоматически:
 *   1. читает параметры ключа из keystore/release-signing.properties (файл и ключ в git не попадают);
 *   2. добавляет signingConfigs.release;
 *   3. подключает его к buildTypes.release вместо отладочной подписи.
 *
 * Если файла с параметрами нет, release-APK собирается НЕПОДПИСАННЫМ (а не отладочным ключом) —
 * такой файл нельзя случайно опубликовать.
 */
const { withAppBuildGradle } = require('expo/config-plugins');

const LOADER = `
// --- Подпись релиза (плагин plugins/withReleaseSigning.js) ---
def releaseSigningFile = new File(projectRoot, "keystore/release-signing.properties")
def releaseSigning = new Properties()
if (releaseSigningFile.exists()) {
    releaseSigningFile.withInputStream { releaseSigning.load(it) }
}
// -------------------------------------------------------------

`;

const RELEASE_CONFIG = `        release {
            if (releaseSigningFile.exists()) {
                // Путь к хранилищу задаётся относительно файла release-signing.properties
                storeFile new File(releaseSigningFile.parentFile, releaseSigning['storeFile'])
                storePassword releaseSigning['storePassword']
                keyAlias releaseSigning['keyAlias']
                keyPassword releaseSigning['keyPassword']
            }
        }
`;

module.exports = function withReleaseSigning(config) {
  // В облачной сборке EAS подпись выполняет сам EAS по credentials.json — плагин не нужен.
  if (process.env.EAS_BUILD) return config;
  return withAppBuildGradle(config, (cfg) => {
    let g = cfg.modResults.contents;
    if (g.includes('withReleaseSigning')) return cfg; // уже применено

    // 1. Загрузка параметров — перед блоком android { }
    g = g.replace(/\nandroid \{\n/, `\n${LOADER}android {\n`);

    // 2. signingConfigs.release — после debug
    g = g.replace(/(signingConfigs \{\n\s+debug \{[\s\S]*?\n\s+\}\n)/, `$1${RELEASE_CONFIG}`);

    // 3. buildTypes.release использует release-подпись
    g = g.replace(
      /(\/\/ see https:\/\/reactnative\.dev\/docs\/signed-apk-android\.\n\s+)signingConfig signingConfigs\.debug/,
      '$1signingConfig releaseSigningFile.exists() ? signingConfigs.release : null',
    );

    if (!g.includes('signingConfigs.release')) {
      throw new Error('withReleaseSigning: не удалось изменить android/app/build.gradle — шаблон Expo изменился.');
    }
    cfg.modResults.contents = g;
    return cfg;
  });
};
