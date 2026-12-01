const esmPackages = [
  '@nestjs',
  'file-type',
  '@tokenizer',
  '@borewit',
  'strtok3',
  'token-types',
  'uint8array-extras',
  'es-toolkit',
  'load-esm',
];

module.exports = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: '.',
  testRegex: '.*\\.spec\\.ts$',
  transform: {
    '^.+\\.ts$': 'ts-jest',
    '^.+\\.m?js$': '<rootDir>/jest-esm.transformer.js',
  },
  transformIgnorePatterns: [`node_modules/(?!(${esmPackages.join('|')})/)`],
  testEnvironment: 'node',
};
