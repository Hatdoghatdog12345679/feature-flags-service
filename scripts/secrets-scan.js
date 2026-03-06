#!/usr/bin/env node

const { execSync } = require('child_process');
const path = require('path');

const cwd = process.cwd();
const dockerCmd = `docker run --rm -v "${cwd}:/pwd" trufflesecurity/trufflehog:latest filesystem /pwd -x /pwd/.trufflehog-exclude`;

try {
  console.log('🔑 Scanning for secrets with TruffleHog...');
  execSync(dockerCmd, { stdio: 'inherit' });
  console.log('✅ Secret scan completed');
} catch (error) {
  console.error('❌ Secret scan failed:', error.message);
  process.exit(1);
}