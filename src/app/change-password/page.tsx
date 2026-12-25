import { ChangePasswordForm } from '@/components/auth/ChangePasswordForm';
import { TabSessionGate } from '@/components/auth/TabSessionGate';
import { requirePasswordChangePageSession } from '@/lib/auth/server-guard';

export const dynamic = 'force-dynamic';

export default async function ChangePasswordPage() {
  const auth = await requirePasswordChangePageSession();

  return (
    <TabSessionGate>
      <ChangePasswordForm
        username={auth.session.sub}
        fullName={auth.displayName}
      />
    </TabSessionGate>
  );
}
