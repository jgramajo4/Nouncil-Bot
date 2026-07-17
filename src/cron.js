import cron from 'node-cron';
import 'dotenv/config';
import { queries } from './db.js';
import { getAllMembers } from './nouncilApi.js';

const MIN_ELIGIBLE_POLLS = Number(process.env.MIN_ELIGIBLE_POLLS || 10);
const REMOVE_THRESHOLD = Number(process.env.PARTICIPATION_REMOVE_THRESHOLD || 70);
const WARN_THRESHOLD = Number(process.env.PARTICIPATION_WARN_THRESHOLD || 75);

export function startParticipationCron(client) {
  const schedule = process.env.CHECK_CRON || '0 9 * * *';
  cron.schedule(schedule, () => runParticipationCheck(client));
  console.log(`Participation check scheduled: ${schedule}`);
}

export async function runParticipationCheck(client) {
  console.log('Running participation check...');

  let apiMembers;
  try {
    apiMembers = await getAllMembers();
  } catch (err) {
    console.error('Failed to fetch Nouncil member stats:', err);
    return;
  }

  // API response is expected to be an array of member objects (see /members endpoint)
  const byDiscordId = new Map(apiMembers.map(m => [m.discordId, m]));

  const guild = await client.guilds.fetch(process.env.DISCORD_GUILD_ID);
  const activeRecords = queries.getAllActive.all();
  const logChannel = process.env.LOG_CHANNEL_ID
    ? await guild.channels.fetch(process.env.LOG_CHANNEL_ID).catch(() => null)
    : null;

  for (const record of activeRecords) {
    const stats = byDiscordId.get(record.discord_id);
    if (!stats) continue; // no stats yet for this member

    const eligiblePolls = stats.completedEligiblePolls ?? 0;
    const rate = stats.completedParticipationRate ?? 100;

    if (eligiblePolls < MIN_ELIGIBLE_POLLS) continue; // not enough sample size yet

    // Idempotency: confirm they still hold the role before acting
    const member = await guild.members.fetch(record.discord_id).catch(() => null);
    if (!member || !member.roles.cache.has(process.env.NOUNCILOR_ROLE_ID)) continue;

    if (rate < REMOVE_THRESHOLD) {
      await member.roles.remove(process.env.NOUNCILOR_ROLE_ID).catch(err => console.error('Role removal failed:', err));
      queries.setRemoved.run({
        discord_id: record.discord_id,
        removed_at: Date.now(),
        removed_reason: `participation ${rate}% over ${eligiblePolls} eligible polls (below ${REMOVE_THRESHOLD}%)`,
      });

      const msg = `You've lost the Nouncilor role: your participation is ${rate}% over ${eligiblePolls} eligible polls, below the required ${REMOVE_THRESHOLD}%. You'd need to be voted back in to regain it.`;
      await member.send(msg).catch(() => {});
      if (logChannel) await logChannel.send(`<@${record.discord_id}> lost the Nouncilor role — ${rate}% participation (${eligiblePolls} eligible polls).`).catch(() => {});
    } else if (rate < WARN_THRESHOLD && !record.warned_at) {
      queries.setWarned.run({ discord_id: record.discord_id, warned_at: Date.now() });
      const msg = `Heads up: your Nouncil participation is ${rate}% over ${eligiblePolls} eligible polls. If it drops below ${REMOVE_THRESHOLD}%, you'll lose the Nouncilor role.`;
      await member.send(msg).catch(() => {});
    }
  }

  console.log('Participation check complete.');
}
