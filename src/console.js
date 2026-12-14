import readline from 'node:readline';

export function startConsole(bot) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: Boolean(process.stdin.isTTY),
    prompt: '> '
  });

  const print = (line = '') => {
    // Keep bot output readable while the user is typing.
    if (process.stdin.isTTY) {
      readline.clearLine(process.stdout, 0);
      readline.cursorTo(process.stdout, 0);
      console.log(line);
      rl.prompt(true);
    } else {
      console.log(line);
    }
  };

  bot.on('status', (status) => print(`[Ownflayer] ${status}`));
  bot.on('chat', ({ username, message }) => print(`[CHAT] <${username}> ${message}`));
  bot.on('warning', (message) => print(`[WARN] ${message}`));
  bot.on('error', (error) => print(`[ERROR] ${error.message}`));

  rl.on('line', async (input) => {
    const line = input.trim();
    if (!line) {
      rl.prompt();
      return;
    }

    if (line === ':help') {
      print('Commands: :help, :status, :reconnect, :quit. Any other input is sent to Minecraft chat.');
    } else if (line === ':status') {
      print(`[Ownflayer] State: ${bot.state}`);
    } else if (line === ':reconnect') {
      await bot.reconnect();
    } else if (line === ':quit') {
      await bot.stop();
      rl.close();
      return;
    } else {
      try {
        bot.chat(line);
      } catch (error) {
        print(`[ERROR] ${error.message}`);
      }
    }

    rl.prompt();
  });

  rl.on('close', () => {
    if (bot.state !== 'stopped') void bot.stop();
  });

  rl.prompt();
  return rl;
}
