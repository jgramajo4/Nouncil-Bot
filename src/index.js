import {
  Client, GatewayIntentBits, Events, EmbedBuilder,
  ActionRowBuilder, ButtonBuilder, ButtonStyle,
  ModalBuilder, TextInputBuilder, TextInputStyle,
} from 'discord.js';
import 'dotenv/config';
import { queries } from './db.js';
import { startParticipationCron } from './cron.js';

const ETH_ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.DirectMessages],
});

client.once(Events.ClientReady, c => {
  console.log(`Logged in as ${c.user.tag}`);
  startParticipationCron(client);
});

client.on(Events.InteractionCreate, async interaction => {
  try {
    if (interaction.isChatInputCommand() && interaction.commandName === 'onboard-nouncilor') {
      await handleOnboardCommand(interaction);
    } else if (interaction.isButton() && interaction.customId.startsWith('start_onboarding:')) {
      await handleStartOnboardingButton(interaction);
    } else if (interaction.isModalSubmit() && interaction.customId.startsWith('wallet_modal:')) {
      await handleWalletModal(interaction);
    } else if (interaction.isButton() && interaction.customId.startsWith('attest:')) {
      await handleAttestButton(interaction);
    }
  } catch (err) {
    console.error(err);
    if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
      await interaction.reply({ content: 'Something went wrong. Please try again or ping a mod.', ephemeral: true });
    }
  }
});

// --- Step 0: admin runs /onboard-nouncilor @user ---
async function handleOnboardCommand(interaction) {
  const member = await interaction.guild.members.fetch(interaction.user.id);
  if (!member.roles.cache.has(process.env.ADMIN_ROLE_ID)) {
    return interaction.reply({ content: 'You do not have permission to run this.', ephemeral: true });
  }

  const target = interaction.options.getUser('user', true);

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`start_onboarding:${target.id}`)
      .setLabel('Start Onboarding')
      .setStyle(ButtonStyle.Primary)
  );

  const content = `Congrats on being voted into Nouncil, <@${target.id}>! Click below to submit your Ethereum wallet and confirm the participation requirement. (Only <@${target.id}> can use this button.)`;

  try {
    await target.send({ content, components: [row] });
    await interaction.reply({ content: `Sent onboarding instructions to <@${target.id}> via DM.`, ephemeral: true });
    return;
  } catch {
    // DM failed — fall back to a channel post. The button is still locked
    // to target.id in handleStartOnboardingButton, so no one else can use it.
  }

  if (!process.env.NOUNCIL_APPLY_CHANNEL_ID) {
    return interaction.reply({ content: `Could not DM <@${target.id}> and no fallback channel is configured (set NOUNCIL_APPLY_CHANNEL_ID).`, ephemeral: true });
  }

  const fallbackChannel = await interaction.guild.channels.fetch(process.env.NOUNCIL_APPLY_CHANNEL_ID).catch(() => null);
  if (!fallbackChannel) {
    return interaction.reply({ content: `Could not DM <@${target.id}> and the fallback channel could not be found.`, ephemeral: true });
  }

  await fallbackChannel.send({ content, components: [row] });
  await interaction.reply({ content: `Could not DM <@${target.id}> — posted onboarding instructions in <#${fallbackChannel.id}> instead.`, ephemeral: true });
}

// --- Step 1: target user clicks "Start Onboarding" -> show wallet modal ---
async function handleStartOnboardingButton(interaction) {
  const targetId = interaction.customId.split(':')[1];
  if (interaction.user.id !== targetId) {
    return interaction.reply({ content: 'This onboarding link is not for you.', ephemeral: true });
  }

  const modal = new ModalBuilder()
    .setCustomId(`wallet_modal:${targetId}`)
    .setTitle('Nouncil Onboarding');

  const walletInput = new TextInputBuilder()
    .setCustomId('wallet_address')
    .setLabel('ETH address to receive a Nouncil NFT')
    .setPlaceholder('0x... (no signature needed, just where you\'d want it sent)')
    .setStyle(TextInputStyle.Short)
    .setRequired(true);

  modal.addComponents(new ActionRowBuilder().addComponents(walletInput));
  await interaction.showModal(modal);
}

// --- Step 2: wallet submitted -> validate, store, show attestation button ---
async function handleWalletModal(interaction) {
  const targetId = interaction.customId.split(':')[1];
  const wallet = interaction.fields.getTextInputValue('wallet_address').trim();

  if (!ETH_ADDRESS_RE.test(wallet)) {
    return interaction.reply({
      content: 'That does not look like a valid Ethereum address (expected `0x` + 40 hex characters). Please try again by clicking Start Onboarding.',
      ephemeral: true,
    });
  }

  queries.upsertWallet.run({ discord_id: targetId, wallet_address: wallet });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`attest:${targetId}`)
      .setLabel('I understand — grant me the role')
      .setStyle(ButtonStyle.Success)
  );

  await interaction.reply({
    content: `Wallet saved: \`${wallet}\`\n\nBefore you get the Nouncilor role: if your voting participation drops below **${process.env.PARTICIPATION_REMOVE_THRESHOLD}%** (after at least ${process.env.MIN_ELIGIBLE_POLLS} eligible polls), you will lose the role and would need to be voted back in. Click below to confirm you understand.`,
    components: [row],
    ephemeral: true,
  });
}

// --- Step 3: attestation confirmed -> grant role ---
async function handleAttestButton(interaction) {
  const targetId = interaction.customId.split(':')[1];
  if (interaction.user.id !== targetId) {
    return interaction.reply({ content: 'This confirmation is not for you.', ephemeral: true });
  }

  const now = Date.now();
  queries.setAttested.run({ discord_id: targetId, attested_at: now });

  const guild = await interaction.client.guilds.fetch(process.env.DISCORD_GUILD_ID);
  const member = await guild.members.fetch(targetId);
  await member.roles.add(process.env.NOUNCILOR_ROLE_ID);

  queries.setRoleGranted.run({ discord_id: targetId, role_granted_at: now });

  await interaction.update({
    content: `You're all set — welcome to Nouncil! You now have the Nouncilor role.`,
    components: [],
  });
}

client.login(process.env.DISCORD_TOKEN);
