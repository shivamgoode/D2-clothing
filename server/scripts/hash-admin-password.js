import bcrypt from "bcryptjs";
import { stdin, stdout, stderr } from "node:process";

async function readPassword() {
  stdin.setEncoding("utf8");
  const interactive = stdin.isTTY;
  let password = "";
  if (interactive) {
    stderr.write("Admin password: ");
    stdin.setRawMode(true);
  }
  try {
    for await (const chunk of stdin) {
      for (const character of chunk) {
        if (character === "\u0003") return null;
        if (character === "\r" || character === "\n") return password;
        if (character === "\u007f" || character === "\b") password = [...password].slice(0, -1).join("");
        else if (character >= " ") password += character;
      }
    }
    return password;
  } finally {
    if (interactive) {
      stdin.setRawMode(false);
      stderr.write("\n");
    }
  }
}

const password = await readPassword();
if (password === null) process.exitCode = 130;
else if (password.length < 12 || Buffer.byteLength(password) > 72) {
  stderr.write("Use an admin password of at least 12 characters and at most 72 UTF-8 bytes.\n");
  process.exitCode = 1;
} else {
  stdout.write(`${await bcrypt.hash(password, 12)}\n`);
}
