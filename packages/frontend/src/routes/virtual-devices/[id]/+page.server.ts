import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params }) => {
  redirect(307, `/devices/${encodeURIComponent(params.id)}/preview`);
};
