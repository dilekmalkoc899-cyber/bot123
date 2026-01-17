import { Client, GatewayIntentBits, REST, Routes, SlashCommandBuilder, PermissionFlagsBits } from "discord.js"
import cron from "node-cron"
import {
  getUserByDiscordId,
  getTaskByIdOrName,
  getActiveSession,
  startSession,
  stopSession,
  getWeeklyData,
  getWeekStart,
  getSetting,
  setSetting,
  getTasksByUser,
} from "../lib/db-helpers"
import { generateChartSVG } from "../lib/chart-generator"

const client = new Client({
  intents: [GatewayIntentBits.Guilds],
})

// Register slash commands
const commands = [
  new SlashCommandBuilder()
    .setName("login")
    .setDescription("Start a study session")
    .addStringOption((option) =>
      option.setName("task").setDescription("Task name or ID").setRequired(true).setAutocomplete(true),
    ),
  new SlashCommandBuilder().setName("logout").setDescription("End your current study session"),
  new SlashCommandBuilder().setName("week").setDescription("View and post your weekly study chart"),
  new SlashCommandBuilder()
    .setName("setchannel")
    .setDescription("Set the channel for weekly autopost (admin only)")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
]

async function registerCommands() {
  const rest = new REST({ version: "10" }).setToken(process.env.DISCORD_BOT_TOKEN!)

  try {
    console.log("Registering slash commands...")
    await rest.put(Routes.applicationCommands(process.env.DISCORD_CLIENT_ID!), {
      body: commands.map((cmd) => cmd.toJSON()),
    })
    console.log("Slash commands registered!")
  } catch (error) {
    console.error("Error registering commands:", error)
  }
}

client.once("ready", () => {
  console.log(`Bot logged in as ${client.user?.tag}`)
  registerCommands()
})

// Handle autocomplete for task names
client.on("interactionCreate", async (interaction) => {
  if (interaction.isAutocomplete()) {
    const user = getUserByDiscordId(interaction.user.id)
    if (!user) {
      await interaction.respond([])
      return
    }

    const tasks = getTasksByUser(user.id)
    const focused = interaction.options.getFocused().toLowerCase()

    const filtered = tasks
      .filter((t) => t.name.toLowerCase().includes(focused))
      .slice(0, 25)
      .map((t) => ({ name: t.name, value: t.name }))

    await interaction.respond(filtered)
    return
  }

  if (!interaction.isChatInputCommand()) return

  const { commandName } = interaction

  // Get user from database
  const user = getUserByDiscordId(interaction.user.id)

  if (commandName === "login") {
    if (!user) {
      await interaction.reply({ content: "Please log in via the web app first!", ephemeral: true })
      return
    }

    const taskInput = interaction.options.getString("task", true)
    const task = getTaskByIdOrName(user.id, taskInput)

    if (!task) {
      await interaction.reply({
        content: `Task "${taskInput}" not found. Create it on the web app first.`,
        ephemeral: true,
      })
      return
    }

    const existing = getActiveSession(user.id)
    if (existing) {
      await interaction.reply({
        content: `You're already tracking "${existing.task_name}"! Use /logout first.`,
        ephemeral: true,
      })
      return
    }

    startSession(user.id, task.id)
    await interaction.reply({ content: `Started tracking **${task.name}**! Use /logout when done.` })
  } else if (commandName === "logout") {
    if (!user) {
      await interaction.reply({ content: "Please log in via the web app first!", ephemeral: true })
      return
    }

    const active = getActiveSession(user.id)
    if (!active) {
      await interaction.reply({ content: "You don't have an active session!", ephemeral: true })
      return
    }

    const session = stopSession(active.id)
    await interaction.reply({
      content: `Stopped tracking **${active.task_name}**. Session: ${session.minutes} minutes logged.`,
    })
  } else if (commandName === "week") {
    if (!user) {
      await interaction.reply({ content: "Please log in via the web app first!", ephemeral: true })
      return
    }

    await interaction.deferReply()

    const weekStart = getWeekStart()
    const data = getWeeklyData(user.id, weekStart)
    const totalHours = data.reduce((sum, d) => sum + d.hours, 0)

    const svg = generateChartSVG(data, user.username, weekStart.toISOString().split("T")[0], totalHours)

    const description = data.map((d) => `${d.dayName}: ${d.hours.toFixed(1)}h`).join("\n")

    await interaction.editReply({
      content: `**Weekly Study Summary**\nWeek of ${weekStart.toISOString().split("T")[0]} | Total: ${totalHours.toFixed(1)} hours`,
      embeds: [
        {
          title: "Study Hours by Day",
          description,
          color: 0x5865f2,
        },
      ],
    })
  } else if (commandName === "setchannel") {
    setSetting("discord_channel", interaction.channelId)
    await interaction.reply({
      content: `Weekly autopost channel set to <#${interaction.channelId}>`,
      ephemeral: true,
    })
  }
})

// Weekly autopost - Sundays at 23:59 America/New_York
cron.schedule(
  "59 23 * * 0",
  async () => {
    const channelId = getSetting("discord_channel")
    if (!channelId) return

    const channel = await client.channels.fetch(channelId)
    if (!channel?.isTextBased()) return

    // This would need to iterate over all users - simplified version
    console.log("Weekly autopost triggered")
  },
  {
    timezone: "America/New_York",
  },
)

// Start the bot
client.login(process.env.DISCORD_BOT_TOKEN)

export default client
