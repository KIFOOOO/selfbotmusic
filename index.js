const { Client, Collection, RichPresence } = require('discord.js-selfbot-v13');
const { LavalinkManager } = require('lavalink-client');
const YouTube = require('youtube-sr').default;
const config = require('./config.json');
const fs = require('fs');
const path = require('path');

const client = new Client({
  checkUpdate: false,
});

client.commands = new Collection();
client.aliases = new Collection();

// Load commands
const commandsPath = path.join(__dirname, 'cmds');
const commandFiles = fs.readdirSync(commandsPath).filter(f => f.endsWith('.js'));
for (const file of commandFiles) {
  const command = require(path.join(commandsPath, file));
  if (command.name && command.execute) {
    client.commands.set(command.name, command);
    if (command.aliases && Array.isArray(command.aliases)) {
      command.aliases.forEach(alias => {
        client.aliases.set(alias, command.name);
      });
    }
  }
}

// Lavalink config in index.js (not config.json)
client.lavalink = new LavalinkManager({

  nodes: [
    {
      id: 'main',
      host: '0.0.0.0',
      port: 2334,
      authorization: 'nextgen',
      secure: false,
      retryAmount: 5,
      retryDelay: 3000,
      requestTimeout: 10000,
    },
  ],
  sendToShard: (guildId, payload) => {
    const guild = client.guilds.cache.get(guildId); 
    if (guild && guild.shard) guild.shard.send(payload);
  },
  linksAllowed: true,
  autoSkip: true,
  client: {}, // will set after ready
  queueStore: null,
  autoResume: true,
  emitNewSongsOnly: true,
  playerOptions: {
    clientBasedPositionUpdateInterval: 150,
    defaultSearchPlatform: 'spsearch',
    onDisconnect: { autoReconnect: false, destroyPlayer: true },
    maxErrorsPerTime: { threshold: 10000, maxAmount: 20 },
    onEmptyQueue: { destroyAfterMs: 90000 },
    useUnresolvedData: true,
  },
  linksBlacklist: [],
  linksWhitelist: [],
  connectOptions: {
    reconnect: false,
    resumeKey: 'default',
    resumeTimeout: 30,
    userAgent: 'Selfbot/1.4.0',
  },
});

// Lavalink events
client.lavalink.on('nodeConnect', node => console.log(`[Lavalink] Node "${node.id}" connected`));
// --- Robust Lavalink node reconnect logic (Jockie-style) ---
const lavalinkReconnectAttempts = {};

function reconnectLavalinkNode(node) {
  const maxAttempts = 10;
  const baseDelay = 3000; // 3 seconds
  if (!lavalinkReconnectAttempts[node.id]) lavalinkReconnectAttempts[node.id] = 0;
  const attempt = ++lavalinkReconnectAttempts[node.id];
  if (attempt > maxAttempts) {
    console.error(`[Lavalink] Node "${node.id}" failed to reconnect after ${maxAttempts} attempts.`);
    return;
  }
  const delay = Math.min(baseDelay * Math.pow(2, attempt - 1), 60000); // exponential backoff, max 60s
  console.log(`[Lavalink] Attempting to reconnect node "${node.id}" (attempt ${attempt}) in ${delay / 1000}s...`);
  setTimeout(async () => {
    try {
      await client.lavalink.init(client.user);
      lavalinkReconnectAttempts[node.id] = 0;
      console.log(`[Lavalink] Node "${node.id}" reconnected successfully.`);
    } catch (err) {
      console.error(`[Lavalink] Reconnect failed for node "${node.id}":`, err);
      reconnectLavalinkNode(node);
    }
  }, delay);
}

client.lavalink.on('nodeDisconnect', (node, reason) => {
  console.log(`[Lavalink] Node "${node.id}" disconnected: ${reason}`);
  reconnectLavalinkNode(node);
});

client.lavalink.on('nodeError', (node, error) => {
  console.error(`[Lavalink] Node "${node.id}" error:`, error);
  reconnectLavalinkNode(node);
});


client.lavalink.on('playerCreate', player => {
  console.log(`[Lavalink] Player created in guild ${player.guildId}`);
});

client.lavalink.on('playerDestroy', (player, reason) => console.log(`[Lavalink] Player destroyed: ${reason}`));

client.lavalink.on('trackEnd', (player, track) => {
  console.log(`[Lavalink] Track ended: ${track.info.title}`);
  // Autoplay logic removed
});


client.on('ready', async () => {
  console.log(`${client.user.tag} is ready!`);

  const rpc = new RichPresence(client)
    .setApplicationId('1114475494458228736') // You can use a custom application ID if you have one
    .setType('WATCHING')
    .setName('NextGen')
    .setDetails('KIFOOO')
    .setState('NextGen | KIFOOO')
    .setAssetsLargeImage('https://cdn.discordapp.com/attachments/1351763779448475738/1405277891503067199/a_7d39f0cd599286e3ccb24bc4ab049dd8.gif?ex=689e3e86&is=689ced06&hm=e0943e99aed1dd12faf50d07e518b77c80ab1c32824038b9b8fdb297a2e0cc00&')
    .setAssetsLargeText('Watching...')
    .setAssetsSmallImage('https://cdn.discordapp.com/attachments/1351763779448475738/1405278038077214833/b91a393f-ac1f-4a9b-9b3e-50c88d4ff782.png?ex=689e3ea9&is=689ced29&hm=6338369db7ac849117c0b01cbd6a0327f392def6fa40892592f186c15b3d1ac3&')
    .setAssetsSmallText('Status')
    .setStartTimestamp(Date.now())
    .setButtons([{ name: 'Join Server', url: 'https://discord.gg/EZqpBArDVU' }]);

  client.user.setActivity(rpc.toJSON());
});

// Message handler
client.on('messageCreate', async message => {
  if (!message.content.startsWith(config.prefix) || message.author.bot) return;
  if (!(message.author.id === config.owner || config.adminIds.includes(message.author.id))) return;

  const args = message.content.slice(config.prefix.length).trim().split(/ +/);
  const cmd = args.shift().toLowerCase();

  const command = client.commands.get(cmd) || client.commands.get(client.aliases.get(cmd));
  if (!command) return;

  try {
    await command.execute(message, args, client);
  } catch (error) {
    console.error(error);
    message.reply('there was an error trying to execute that command!');
  }
});

client.login(config.token);

client.once('ready', async () => {
  console.log(`Logged in as ${client.user.tag}`);

  // Set Lavalink client info here — very important
  client.lavalink.client = {
    id: client.user.id,
    username: client.user.username,
  };

  try {
    await client.lavalink.init(client.user);
    console.log('Lavalink initialized.');
  } catch (err) {
    console.error('Lavalink failed to initialize:', err);
  }
});

// Forward raw discord events to Lavalink
client.on('raw', data => client.lavalink.sendRawData(data));

client.login(config.token);
