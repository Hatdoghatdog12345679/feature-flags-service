#!/usr/bin/env node

const { execSync } = require('child_process');

const cwd = process.cwd();
const dockerCmd = `docker run --rm -v "${cwd}:/pwd" trufflesecurity/trufflehog:latest filesystem /pwd -x /pwd/.trufflehog-exclude`;

try {
  process.stdout.write('🔑 Scanning for secrets with TruffleHog...\n');
  execSync(dockerCmd, { stdio: 'inherit' });
  process.stdout.write('✅ Secret scan completed\n');
} catch (error) {
  process.stderr.write(`❌ Secret scan failed: ${error.message}\n`);
  process.exit(1);
}