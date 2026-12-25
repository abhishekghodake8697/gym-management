import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import readline from 'node:readline';

function printEnvSnippet(password) {
  const hash = bcrypt.hashSync(password, 12);
  const secret = crypto.randomBytes(32).toString('hex');
  console.log('\nGenerated credentials for .env.local:\n');
  console.log(`MANAGER_PASSWORD_HASH='${hash}'`);
  console.log(`AUTH_SESSION_SECRET=${secret}\n`);
  console.log(
    'Note: Keep single quotes around MANAGER_PASSWORD_HASH in .env.local so $ characters are not expanded.'
  );
  console.log(
    'When pasting into Vercel Environment Variables UI, paste the raw hash without surrounding single quotes.\n'
  );
}

const argPassword = process.argv[2];

if (argPassword) {
  if (argPassword.length < 8) {
    console.error('Error: Please choose a password of at least 8 characters.');
    process.exit(1);
  }
  printEnvSnippet(argPassword);
} else {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  rl.question('Enter floor manager password (min 8 chars): ', (answer) => {
    rl.close();
    if (!answer || answer.length < 8) {
      console.error('Error: Please choose a password of at least 8 characters.');
      process.exit(1);
    }
    printEnvSnippet(answer);
  });
}
