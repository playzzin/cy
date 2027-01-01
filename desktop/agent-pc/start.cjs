'use strict';
// Opt in with node --require ./desktop/agent-pc/start.cjs <local preview entry point>.
// No HTTP listener, daemon, startup registration or external network transport.
const path=require('node:path');
const {createConnector}=require('./connector.cjs');
const root=path.resolve(__dirname,'../../artifacts/agent-pc-lab');
require('node:fs').mkdirSync(path.dirname(root),{recursive:true});
Object.defineProperty(globalThis,Symbol.for('cy.local.pc.v1'),{value:createConnector(root)});
