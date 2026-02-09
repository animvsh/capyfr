/**
 * WaitlistStatus Page
 *
 * Displayed to users who have completed onboarding but are not yet approved.
 * Shows waitlist status, next steps, and auto-redirects when approved.
 */

import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';

type WaitlistStatus = 'pending' | 'approved' | 'rejected';

export default function WaitlistStatus() {
  const navigate = useNavigate();
  const { user, waitlistStatus, isApproved } = useAuth();
  const [status, setStatus] = useState<WaitlistStatus>(waitlistStatus as WaitlistStatus || 'pending');
  const [checking, setChecking] = useState(false);

  // Auto-redirect when approved
  useEffect(() => {
    if (isApproved) {
      navigate('/app');
    }
  }, [isApproved, navigate]);

  // Poll for approval status every 30 seconds
  useEffect(() => {
    if (!user || isApproved) return;

    const interval = setInterval(async () => {
      setChecking(true);
      try {
        const { data } = await supabase
          .from('profiles')
          .select('waitlist_status, approved_at')
          .eq('user_id', user.id)
          .single();

        if (data?.waitlist_status) {
          setStatus(data.waitlist_status as WaitlistStatus);
          if (data.waitlist_status === 'approved') {
            window.location.reload();
          }
        }
      } catch (error) {
        console.error('Error checking waitlist status:', error);
      } finally {
        setChecking(false);
      }
    }, 30000);

    return () => clearInterval(interval);
  }, [user, isApproved]);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate('/');
  };

  if (status === 'approved' || isApproved) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="text-center">
          <div className="h-12 w-12 animate-spin rounded-full border-4 border-primary border-t-transparent mx-auto mb-4" />
          <p className="text-lg font-medium">Setting up your workspace...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="flex items-center justify-center px-6 py-8 border-b-2 border-border">
        <div className="flex items-center gap-3">
          <div className="h-12 w-12 bg-gradient-to-br from-indigo-500 to-purple-500 rounded-full flex items-center justify-center">
            <span className="text-2xl">🦫</span>
          </div>
          <span className="text-2xl font-extrabold text-foreground">Capy</span>
        </div>
      </header>

      {/* Main Content */}
      <main className="px-6 py-12">
        <div className="mx-auto max-w-lg">
          {status === 'pending' ? (
            <>
              {/* Pending State */}
              <div className="text-center mb-8">
                <div className="inline-flex items-center justify-center h-20 w-20 rounded-full bg-amber-500/10 mb-6">
                  <i className="fa-solid fa-hourglass-half text-4xl text-amber-500" />
                </div>
                <h1 className="text-3xl font-extrabold text-foreground mb-3">
                  You're on the waitlist!
                </h1>
                <p className="text-lg text-muted-foreground">
                  Thanks for signing up. We're reviewing your application and will get back to you soon.
                </p>
              </div>

              {/* What happens next card */}
              <div className="rounded-2xl border-2 border-border bg-card p-6 mb-6">
                <h2 className="text-lg font-bold text-foreground mb-4">What happens next?</h2>
                <ul className="space-y-3">
                  <li className="flex items-start gap-3">
                    <div className="flex-shrink-0 h-6 w-6 rounded-full bg-primary/10 flex items-center justify-center">
                      <i className="fa-solid fa-check text-xs text-primary" />
                    </div>
                    <div>
                      <p className="font-medium text-foreground">We'll review your profile</p>
                      <p className="text-sm text-muted-foreground">Our team reviews new applications to ensure quality.</p>
                    </div>
                  </li>
                  <li className="flex items-start gap-3">
                    <div className="flex-shrink-0 h-6 w-6 rounded-full bg-primary/10 flex items-center justify-center">
                      <i className="fa-solid fa-envelope text-xs text-primary" />
                    </div>
                    <div>
                      <p className="font-medium text-foreground">You'll get an email notification</p>
                      <p className="text-sm text-muted-foreground">We'll send you an email once your account is approved.</p>
                    </div>
                  </li>
                  <li className="flex items-start gap-3">
                    <div className="flex-shrink-0 h-6 w-6 rounded-full bg-primary/10 flex items-center justify-center">
                      <i className="fa-solid fa-rocket text-xs text-primary" />
                    </div>
                    <div>
                      <p className="font-medium text-foreground">Start using Capy</p>
                      <p className="text-sm text-muted-foreground">Once approved, this page will automatically redirect you to the app.</p>
                    </div>
                  </li>
                </ul>
              </div>

              {/* Checking status indicator */}
              {checking && (
                <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground mb-6">
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                  <span>Checking for approval...</span>
                </div>
              )}

              {/* Contact section */}
              <div className="text-center p-4 rounded-xl bg-muted/30">
                <p className="text-sm text-muted-foreground">
                  Have questions? Contact us at{' '}
                  <a href="mailto:support@capyfr.com" className="text-primary font-medium hover:underline">
                    support@capyfr.com
                  </a>
                </p>
              </div>
            </>
          ) : (
            <>
              {/* Rejected State */}
              <div className="text-center mb-8">
                <div className="inline-flex items-center justify-center h-20 w-20 rounded-full bg-red-500/10 mb-6">
                  <i className="fa-solid fa-xmark text-4xl text-red-500" />
                </div>
                <h1 className="text-3xl font-extrabold text-foreground mb-3">
                  Application Not Approved
                </h1>
                <p className="text-lg text-muted-foreground">
                  Unfortunately, we couldn't approve your application at this time.
                </p>
              </div>

              {/* Rejected info card */}
              <div className="rounded-2xl border-2 border-border bg-card p-6 mb-6">
                <h2 className="text-lg font-bold text-foreground mb-4">What can I do?</h2>
                <ul className="space-y-3 text-left">
                  <li className="flex items-start gap-3">
                    <i className="fa-solid fa-circle-info text-primary mt-0.5" />
                    <p className="text-sm text-muted-foreground">
                      This could be due to incomplete information or other factors. Feel free to apply again in the future.
                    </p>
                  </li>
                  <li className="flex items-start gap-3">
                    <i className="fa-solid fa-envelope text-primary mt-0.5" />
                    <p className="text-sm text-muted-foreground">
                      If you believe this is a mistake, please contact our support team.
                    </p>
                  </li>
                </ul>
              </div>

              {/* Contact section */}
              <div className="text-center p-4 rounded-xl bg-muted/30 mb-6">
                <p className="text-sm text-muted-foreground mb-4">
                  Questions? We're here to help.
                </p>
                <a
                  href="mailto:support@capyfr.com"
                  className="inline-flex items-center gap-2 px-6 py-3 bg-primary text-primary-foreground rounded-full font-medium hover:bg-primary/90 transition-colors"
                >
                  <i className="fa-solid fa-envelope" />
                  Contact Support
                </a>
              </div>

              {/* Logout button */}
              <div className="text-center">
                <button
                  onClick={handleLogout}
                  className="text-sm text-muted-foreground hover:text-foreground transition-colors"
                >
                  Log out
                </button>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
