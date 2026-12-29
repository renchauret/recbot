import { ChatInputCommandInteraction, SlashCommandBuilder } from 'discord.js'
import type { RecbotCommand } from '../commands.ts'
import { modifyRecs } from '../../db/db.ts'
import { addRecFirst, formatRecs } from '../utils.ts'
import { logger } from '../../util/logger.ts'

export const recfirst: RecbotCommand = {
    data: new SlashCommandBuilder()
        .setName('recfirst')
        .setDescription('Adds the following string to the front of your recommendation queue.')
        .addStringOption(option =>
            option.setName('recommendation')
                .setDescription('Enter the name of or link to your recommendation.')
                .setRequired(true)
        ),
    execute: async (interaction: ChatInputCommandInteraction) => {
        const user = interaction.user
        const recommendation = interaction.options.getString('recommendation')
        let message: string
        try {
            const recs = await modifyRecs(interaction.guildId, user.id, user.displayName, (recs: string[]) =>
                addRecFirst(recs, recommendation)
            )
            message = `${user.displayName} recommended <${recommendation}> at the front of their queue\n### New rec queue:\n${formatRecs(recs)}`
        } catch (e) {
            logger.error(`Failed to perform recfirst command for user ${user.id} in guild ${interaction.guildId}: ${e}`)
            message = 'An error occurred. Please try again.'
        }
        try {
            await interaction.reply(message)
        } catch (e) {
            logger.error(`Failed to respond to recfirst interaction from user ${user.id} in guild ${interaction.guildId}: ${e}`)
        }
    }
}
