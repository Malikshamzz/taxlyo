import { runDiagnostics } from '../src/features/tax-engine/tests/tax-engine.test';

const { passed, logs } = runDiagnostics();
console.log(logs.join('\n'));

if (passed) {
  console.log('\n✨ ALL DIAGNOSTIC TESTS PASSED SUCCESSFULLY! ✨\n');
  process.exit(0);
} else {
  console.error('\n❌ DIAGNOSTIC TESTS FAILED! ❌\n');
  process.exit(1);
}
