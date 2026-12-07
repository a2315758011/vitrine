export interface SkillEntry {
  slug: string;
  role: string;
  summary: string;
  githubUrl: string;
}

export const SKILLS_INSTALL_COMMAND = 'npx skills add felixpy/vitrine';
export const SKILLS_INSTALL_PROMPT =
  'Install the 3D agent skills from https://github.com/felixpy/vitrine';
export const SKILLS_GITHUB_ROOT_URL = 'https://github.com/felixpy/vitrine/tree/main/skills';

const RAW_SKILLS: ReadonlyArray<Omit<SkillEntry, 'githubUrl'>> = [
  {
    slug: 'vitrine-director',
    role: 'Orchestrator',
    summary: 'Routes any 3D idea from sketch to flagship across intent contracts and craft gates.',
  },
  {
    slug: 'vitrine-creative-direction',
    role: 'Ideation',
    summary: 'Turns a one-sentence spark into coherent concept briefs, archetypes, and moods.',
  },
  {
    slug: 'vitrine-lookdev',
    role: 'LookDev',
    summary: 'Engine-agnostic checklists for metric scale, AgX exposure, PBR, and causality.',
  },
  {
    slug: 'vitrine-blender',
    role: 'Blender 5.x',
    summary: 'Headless Python modeling, Cycles bakes, Draco GLB export, and mesh QA scripts.',
  },
  {
    slug: 'vitrine-threejs-webgpu',
    role: 'WebGPU + TSL',
    summary: 'Node materials, optical water, atmosphere, compute particles, NPR, and physics.',
  },
  {
    slug: 'vitrine-soundscape',
    role: 'Web Audio',
    summary:
      'Zero-asset procedural ambience, convolution IR reverb, foley, and loudness mastering.',
  },
  {
    slug: 'vitrine-visual-qa',
    role: 'Visual QA',
    summary: 'Screenshot-gated shot matrices, histogram and banding audits, and 20-point rubrics.',
  },
  {
    slug: 'vitrine-cinematography',
    role: 'Cinematography',
    summary: 'Lens optics, Stage Protocol capture, and locked 60fps BT.709 video mastering.',
  },
];

export const SKILLS: readonly SkillEntry[] = RAW_SKILLS.map((skill) => ({
  ...skill,
  githubUrl: `${SKILLS_GITHUB_ROOT_URL}/${skill.slug}`,
}));
