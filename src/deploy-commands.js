import { REST, Routes, SlashCommandBuilder } from 'discord.js';
import 'dotenv/config';

const commands = [
  new SlashCommandBuilder()
    .setName('onboard-nouncilor')
    .setDescription('Start onboarding for a newly-voted-in Nouncilor')
    .addUserOption(option =>
      option.setName('user')
        .setDescription('The user who was voted in')
        .setRequired(true))
    .toJSON(),
];

const rest = new REST().setToken(process.env.DISCORD_TOKEN);

try {
  console.log('Registering slash commands...');
  await rest.put(
    Routes.applicationGuildCommands(process.env.DISCORD_CLIENT_ID, process.env.DISCORD_GUILD_ID),
    { body: commands }
  );
  console.log('Slash commands registered.');
} catch (err) {
  console.error(err);
}
