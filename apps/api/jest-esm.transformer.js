const tsJest = require('ts-jest').default;
const transformer = tsJest.createTransformer({
  tsconfig: {
    allowJs: true,
    module: 'CommonJS',
    target: 'ES2022',
    esModuleInterop: true,
  },
});

module.exports = {
  process(sourceText, sourcePath, options) {
    let rewritten = sourceText.replace(
      /\bconst\s+require\s*=\s*createRequire\s*\(\s*import\.meta\.url\s*\)\s*;?/g,
      ''
    );
    if (rewritten.includes('import.meta.url')) {
      rewritten = rewritten.replace(
        /import\.meta\.url/g,
        'require("url").pathToFileURL(__filename).href'
      );
    }
    return transformer.process(rewritten, sourcePath, options);
  },
  getCacheKey(sourceText, sourcePath, options) {
    return transformer.getCacheKey(sourceText, sourcePath, options) + ':v2';
  },
};
