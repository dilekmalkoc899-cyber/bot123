// Bot entry point - run with: node bot/start.js
// This file registers ts-node and loads the TypeScript bot

require("ts-node").register({
  compilerOptions: {
    module: "commonjs",
    target: "ES2020",
    esModuleInterop: true,
    resolveJsonModule: true,
    moduleResolution: "node",
    strict: false,
    skipLibCheck: true,
    paths: {
      "@/*": ["./*"],
    },
  },
  transpileOnly: true,
})

// Load environment variables
require("dotenv").config()

// Set up module alias for @/
const path = require("path")
const moduleAlias = require("module-alias")
moduleAlias.addAlias("@", path.resolve(__dirname, ".."))

// Start the bot
require("./index.ts")
