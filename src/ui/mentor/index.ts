/**
 * Private mentor UI (stage 3). Components consume the MentorView / MentorActions contracts of
 * src/mentor/types.ts; none of them reads or writes shared game state.
 *
 * Desktop:  MentorCard (top of the side column), Thermometer (beside the board).
 * Phones:   MentorPeek (just above the action bar), MentorSheet, MentorHintButton and
 *           MentorButton (thumb bar), Thermometer.
 * Anywhere: WarningDialog, MentorSettingsPanel / MentorSettingsSheet, Curtain,
 *           PrivateMentorSetup and CurtainSwitch (hot-seat start, in the game or on the setup
 *           screen), PrivateSummaryDialog ("Ver meu resumo"), GlossaryText (any text with
 *           glossary terms).
 */
export { Curtain, type CurtainProps } from './Curtain'
export { GlossaryChips, GlossaryTerm, GlossaryText, type GlossaryTextProps } from './GlossaryText'
export { MentorButton, MentorHintButton, MentorIconButton } from './MentorButtons'
export type { MentorButtonProps, MentorHintButtonProps, MentorIconButtonProps } from './MentorButtons'
export { MentorCard, type MentorCardProps } from './MentorCard'
export { MentorContent, MentorOrb } from './MentorContent'
export { MentorIcon, type MentorIconName } from './MentorIcon'
export { MentorPeek, MentorSheet, type MentorPeekProps, type MentorSheetProps } from './MentorPhone'
export { MentorSettingsPanel, type MentorSettingsPanelProps } from './MentorSettingsPanel'
export { MentorSettingsSheet, type MentorSettingsSheetProps } from './MentorSettingsSheet'
export { CurtainSwitch, PrivateMentorSetup } from './PrivateMentorSetup'
export type { CurtainSwitchProps, PrivateMentorSetupProps, PrivateMentorSetupResult, PrivateSetupStep } from './PrivateMentorSetup'
export { PrivateSummaryDialog, type PrivateSummaryDialogProps } from './PrivateSummaryDialog'
export { Thermometer, type ThermometerProps } from './Thermometer'
export { WarningDialog, type WarningDialogProps } from './WarningDialog'
export { describeAdvantage, type AdvantageReading } from './advantageText'
export { splitGlossaryTerms } from './glossaryMatch'
export { FEATURE_DESCRIPTION, PRESET_DESCRIPTION, idleLine } from './mentorText'
