// Commands the reader knows by name but does not act on. Anything in neither
// list is unknown, and counts as something that could change the answer.

/** Words that must match in turn. Alternatives are divided by `|`. */
export type Pattern = string

/** These do not change the analysis. */
export const LEFT_OUT: [Pattern, string][] = [
  ['INPUT WIDTH', 'It sets the width of the file.'],
  ['OUTPUT WIDTH', 'It sets the width of the printed output.'],
  ['PAGE', 'It sets out the printed output.'],
  ['PRINT', 'It prints results.'],
  ['DRAW', 'It draws results.'],
  ['LOAD LIST', 'It picks which results to print or design for.'],
  ['SET NL', 'It sets aside memory for load cases.'],
  ['SET ECHO', 'It changes the printed output.'],
]

/** A block: how it starts, how it ends, and what it is for. */
export type Block = [start: Pattern, end: Pattern, why: string]

/** Blocks that do not change the analysis. */
export const BLOCKS: Block[] = [
  ['START JOB', 'END JOB', 'It describes the job.'],
  ['START GROUP', 'END GROUP', 'It names groups of joints and members.'],
  ['START USER', 'END', 'It lists section sizes. Sections are asked for by name.'],
  ['DEFINE ENVELOPE', 'END DEFINE', 'It groups load cases for printed results.'],
]

/** Design. It uses the results and does not change them, once the analysis is done. */
export const DESIGN: Pattern[] = [
  'PARAMETER|PARAMETERS',
  'CODE',
  'CHECK CODE',
  'STEEL TAKE',
  'STEEL MEMBER',
  'MEMBER TAKE',
  'START CONCRETE',
  'END CONCRETE',
  'DESIGN',
  'CONCRETE',
  'SELECT',
]

/** These change the answer, and are not supported yet. */
export const UNSUPPORTED: [Pattern, string][] = [
  ['SET Z', 'It makes z the upward axis.'],
  ['MEMBER TENSION', 'These members only work in tension.'],
  ['MEMBER COMPRESSION', 'These members only work in compression.'],
  ['MEMBER CABLE', 'Cables change stiffness with load.'],
  ['MEMBER OFFSET|OFFSETS', 'Members that start away from their joints come in version 0.4.'],
  ['MEMBER PRESTRESS', 'It adds forces to members.'],
  ['MEMBER POSTSTRESS', 'It adds forces to members.'],
  ['MEMBER CRACKED', 'It reduces member stiffness.'],
  ['MEMBER IMPERFECTION', 'It changes the shape of the members.'],
  ['ELEMENT', 'Plates come in version 0.9.'],
  ['PLATE', 'Plates come in version 0.9.'],
  ['SURFACE', 'Plates come in version 0.9.'],
  ['SOLID', 'Solid elements are not supported.'],
  ['MASTER|SLAVE|DIAPHRAGM', 'It ties joints together.'],
  ['FLOOR', 'It spreads a floor load to members. This comes in version 0.5.'],
  ['ONEWAY', 'It spreads a floor load to members. This comes in version 0.5.'],
  ['AREA LOAD', 'It spreads a floor load to members. This comes in version 0.5.'],
  ['WIND', 'Wind loads made by the program come in version 0.5.'],
  ['1893 LOAD', 'Earthquake loads made by the program come in version 0.5.'],
  ['REPEAT LOAD', 'It builds a load case from others.'],
  ['REFERENCE LOAD', 'It uses loads defined elsewhere.'],
  ['TEMPERATURE', 'It loads members by changing their temperature.'],
  ['SUPPORT DISPLACEMENT', 'It moves the supports.'],
  ['GENERATE LOAD', 'It makes load cases.'],
  ['SPECTRUM', 'It is an earthquake analysis.'],
  ['MODAL', 'It finds the natural vibration.'],
  ['CALCULATE', 'It finds the natural vibration.'],
  ['PDELTA', 'It allows for the sway of the structure. This comes in version 0.7.'],
  ['CHANGE', 'It changes the model between analyses.'],
  ['INACTIVE', 'It takes members out of the analysis.'],
  ['DELETE', 'It removes joints or members.'],
  ['IGNORE', 'It leaves parts of the file out.'],
  ['SEPARATOR', 'It changes the character that separates data.'],
  ['SUBSTRUCTURE', 'It joins several models.'],
  ['CUT OFF', 'It is for vibration analysis.'],
]

/**
 * Commands not read whose own lines start with words, such as TYPE or YRANGE.
 * After any other command, a line starting with a word the app does not know is
 * a command of its own.
 */
export const WORDY: Pattern[] = ['DEFINE', 'FLOOR', 'ONEWAY', 'AREA', 'SPECTRUM']

/** Blocks that may change the answer. */
export const UNSUPPORTED_BLOCKS: Block[] = [['DEFINE REFERENCE', 'END DEFINE', 'It sets up loads used elsewhere.']]
