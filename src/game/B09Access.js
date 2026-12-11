export const B09_ACCESS_SOURCE = `const activeProfile = "maintenance";
const airlockProfiles = ["command"];

const canOpenAirlock =
  airlockProfiles.includes(activeProfile);`;

function parseProfiles(list) {
  const entries = list.trim().replace(/,\s*$/, '');
  return entries ? entries.split(',').map(value => /^\s*(['"])([a-z][a-z0-9_-]*)\1\s*$/.exec(value)?.[2]) : [];
}

export function extractB09AccessListLine(text) {
  for (const match of text.matchAll(/\b(?:const\s+)?airlockProfiles\s*=\s*\[([^\[\]]{0,180})\]/g)) {
    const profiles = parseProfiles(match[1]);
    if (profiles.includes('maintenance') && !profiles.includes(undefined)) {
      return `const airlockProfiles = [${profiles.map(value => JSON.stringify(value)).join(', ')}];`;
    }
  }
  return '';
}

// Read the role list from this in-game file. The editor never executes submitted JavaScript.
export function readB09AccessSource(source) {
  const program = /^\s*const\s+activeProfile\s*=\s*(['"])maintenance\1\s*;\s*const\s+airlockProfiles\s*=\s*\[([^\]]*)\]\s*;\s*const\s+canOpenAirlock\s*=\s*airlockProfiles\s*\.\s*includes\s*\(\s*activeProfile\s*\)\s*;?\s*$/;
  const match = program.exec(source);
  if (!match) {
    return { error: 'CONFIG INVALID · 此终端只接受对 airlockProfiles 名单的修改。' };
  }
  const profiles = parseProfiles(match[2]);
  if (profiles.some(value => value === undefined)) {
    return { error: 'SYNTAX ERROR · 名单中的身份名称须加引号，并用逗号分隔。' };
  }
  return { canOpenAirlock: profiles.includes('maintenance') };
}
