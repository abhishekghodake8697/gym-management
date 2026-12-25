import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import readline from 'node:readline';

function printEnvSnippet(password) {
  const hash = bcrypt.hashSync(password, 12);
  const secret = crypto.randomBytes(32).toString('hex');
  const sysAdminKey = crypto.randomBytes(32).toString('hex');
  console.log('\nGenerated credentials for .env.local:\n');
  console.log(`MANAGER_PASSWORD_HASH='${hash}'`);
  console.log(`AUTH_SESSION_SECRET=${secret}`);
  console.log(`SYS_ADMIN_KEY=${sysAdminKey}\n`);
  console.log(
    'Note: Keep single quotes around MANAGER_PASSWORD_HASH in .env.local so $ characters are not expanded.'
  );
  console.log(
    'When pasting into Vercel Environment Variables UI, paste the raw hash without surrounding single quotes.\n'
  );
}

const argPassword = process.argv[2];

if (argPassword) {
  printEnvSnippet(argPassword);
} else {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  rl.question('Enter floor manager password: ', (answer) => {
    rl.close();
    if (!answer) {
      console.error('Error: Password cannot be empty.');
      process.exit(1);
    }
    printEnvSnippet(answer);
  });
}
