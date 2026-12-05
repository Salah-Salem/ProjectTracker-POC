import { z } from 'zod';

// Field limits mirror the service's TeamRequest (Team.NameMaxLength / DescriptionMaxLength).
export const TEAM_MAX = { name: 100, description: 1000 } as const;

export const teamSchema = z.object({
  name: z.string().trim().min(1, 'validation.required').max(TEAM_MAX.name, 'validation.maxLength'),
  description: z.string().trim().max(TEAM_MAX.description, 'validation.maxLength'),
  /** '' = no leader. */
  teamLeaderId: z.string(),
});
export type TeamForm = z.infer<typeof teamSchema>;
