// Configuracion de Karma: ejecuta las pruebas unitarias (Jasmine) en Chrome y genera
// el reporte de cobertura con Istanbul (karma-coverage) en coverage/cineforo-web/lcov.info,
// que luego lee SonarQube (ver sonar-project.properties).
module.exports = function (config) {
  config.set({
    basePath: '',
    frameworks: ['jasmine'],
    plugins: [
      require('karma-jasmine'),
      require('karma-chrome-launcher'),
      require('karma-jasmine-html-reporter'),
      require('karma-coverage'),
    ],
    client: {
      jasmine: { random: false },
      clearContext: false, // deja visible el resultado de Jasmine en el navegador
    },
    jasmineHtmlReporter: { suppressAll: true },
    coverageReporter: {
      dir: require('path').join(__dirname, './coverage/cineforo-web'),
      subdir: '.',
      reporters: [
        { type: 'html' },          // coverage/cineforo-web/index.html (para revisar en el navegador)
        { type: 'lcovonly' },      // coverage/cineforo-web/lcov.info (para SonarQube)
        { type: 'text-summary' },  // resumen en la terminal
      ],
      // Si la cobertura baja del 80 %, las pruebas fallan
      check: {
        global: { statements: 80, branches: 80, functions: 80, lines: 80 },
      },
    },
    reporters: ['progress', 'kjhtml'],
    browsers: ['Chrome'],
    customLaunchers: {
      // Chrome sin ventana, para ejecutar las pruebas en la terminal o en Docker
      ChromeHeadlessCI: { base: 'ChromeHeadless', flags: ['--no-sandbox'] },
    },
    restartOnFileChange: true,
  });
};
