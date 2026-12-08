import Link from 'next/link';
import {
  ArrowRight,
  Award,
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  FolderOpen,
  Gavel,
  GraduationCap,
  KeyRound,
  Layers,
  Mail,
  Phone,
  Shield,
  ShieldCheck,
  User,
  Users,
} from 'lucide-react';

export type ProfileSummary = {
  name: string;
  email: string;
  phone?: string | null;
  role: string;
  designation?: string | null;
  organization?: string | null;
  active?: boolean | null;
  email_verified?: boolean | null;
  created_at?: string | null;
};

export type ParticipantProfileExtras = {
  teamName: string | null;
  teamCode: string | null;
  teamKind: string | null;
  teamStatus: string | null;
  memberCount: number;
  college: string | null;
  department: string | null;
  problemTitle: string | null;
  submissionCount: number;
};

export type JudgeProfileExtras = {
  assignedRounds: string[];
  assignedTeamsCount: number;
  completedEvaluations: number;
  pendingEvaluations: number;
};

const roleConfig: Record<string, {label: string; subtitle: string; Icon: typeof User}> = {
  participant: {
    label: 'Participant',
    subtitle: 'Hackathon competitor account',
    Icon: Award,
  },
  judge: {
    label: 'Judge',
    subtitle: 'Official evaluation panelist',
    Icon: Gavel,
  },
  admin: {
    label: 'Organizer',
    subtitle: 'Hackathon administrator',
    Icon: Shield,
  },
};

function formatJoinDate(iso?: string | null): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
}

function getInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'H'
  );
}

export default function ProfileCard({
  profile,
  participant,
  judge,
}: {
  profile: ProfileSummary;
  participant?: ParticipantProfileExtras;
  judge?: JudgeProfileExtras;
}) {
  const roleInfo = roleConfig[profile.role] ?? roleConfig.participant;
  const RoleIcon = roleInfo.Icon;
  const initials = getInitials(profile.name);
  const joined = formatJoinDate(profile.created_at);

  const detailItems: {
    key: string;
    label: string;
    value: string;
    Icon: typeof Mail;
  }[] = [
    {key: 'email', label: 'Email address', value: profile.email, Icon: Mail},
    {
      key: 'phone',
      label: 'Phone number',
      value: profile.phone?.trim() || 'Not provided',
      Icon: Phone,
    },
  ];

  if (profile.role === 'judge') {
    detailItems.push(
      {
        key: 'designation',
        label: 'Designation',
        value: profile.designation?.trim() || 'Not specified',
        Icon: Briefcase,
      },
      {
        key: 'organization',
        label: 'Organization',
        value: profile.organization?.trim() || 'Not specified',
        Icon: Building2,
      },
    );
  }

  if (profile.role === 'participant' && participant) {
    if (participant.college || participant.department) {
      detailItems.push({
        key: 'institution',
        label: 'College & department',
        value: [participant.college, participant.department].filter(Boolean).join(' · '),
        Icon: GraduationCap,
      });
    }
    if (participant.teamName) {
      detailItems.push({
        key: 'team',
        label: 'Registered team',
        value: `${participant.teamName} (${participant.teamCode})`,
        Icon: Users,
      });
    }
    if (participant.problemTitle) {
      detailItems.push({
        key: 'problem',
        label: 'Selected problem statement',
        value: participant.problemTitle,
        Icon: FileText,
      });
    }
  }

  detailItems.push(
    {
      key: 'status',
      label: 'Account status',
      value:
        profile.role === 'participant' && profile.email_verified
          ? 'Active · Email verified'
          : profile.active !== false
            ? 'Active'
            : 'Inactive',
      Icon: ShieldCheck,
    },
    {
      key: 'joined',
      label: 'Member since',
      value: joined,
      Icon: Calendar,
    },
  );

  return (
    <div className="profile-showcase stack">
      <section className="card profile-hero-card" data-role={profile.role}>
        <div className="profile-hero-banner" aria-hidden="true" />
        <div className="profile-hero-body">
          <div className="profile-identity">
            <div className="profile-avatar-lg" aria-hidden="true">
              {initials}
            </div>
            <div className="profile-identity-copy">
              <div className="profile-badges">
                <span className="profile-role-pill">
                  <RoleIcon size={13} aria-hidden="true" />
                  {roleInfo.label}
                </span>
                {profile.active !== false && (
                  <span className="profile-status-pill">
                    <CheckCircle2 size={13} aria-hidden="true" />
                    {profile.role === 'participant' && profile.email_verified ? 'Verified' : 'Active'}
                  </span>
                )}
              </div>
              <h2>{profile.name}</h2>
              <p className="profile-subtitle">
                {profile.role === 'judge' && (profile.designation || profile.organization)
                  ? [profile.designation, profile.organization].filter(Boolean).join(' · ')
                  : profile.email}
              </p>
            </div>
          </div>

          <div className="profile-hero-actions">
            <Link className="btn secondary" href="/reset-password">
              <KeyRound size={15} aria-hidden="true" />
              Change password
            </Link>
          </div>
        </div>

        {profile.role === 'participant' && participant && (
          <div className="profile-stats-strip">
            <div className="profile-stat">
              <span className="profile-stat-label">Team</span>
              <strong>{participant.teamName || 'Not registered'}</strong>
              <span className="profile-stat-meta">
                {participant.teamCode
                  ? `${participant.teamCode} · ${participant.memberCount} ${participant.memberCount === 1 ? 'member' : 'members'}`
                  : 'Complete registration to join'}
              </span>
            </div>
            <div className="profile-stat">
              <span className="profile-stat-label">Registration</span>
              <strong className="team-status">{participant.teamStatus || 'Open'}</strong>
              <span className="profile-stat-meta">
                {participant.teamKind ? `${participant.teamKind} participation` : 'Ready to register'}
              </span>
            </div>
            <div className="profile-stat">
              <span className="profile-stat-label">Submissions</span>
              <strong>{participant.submissionCount}</strong>
              <span className="profile-stat-meta">
                {participant.problemTitle ? 'Problem selected' : 'No problem selected yet'}
              </span>
            </div>
          </div>
        )}

        {profile.role === 'judge' && judge && (
          <div className="profile-stats-strip">
            <div className="profile-stat">
              <span className="profile-stat-label">Assigned rounds</span>
              <strong>{judge.assignedRounds.length}</strong>
              <span className="profile-stat-meta">
                {judge.assignedRounds.length ? judge.assignedRounds.slice(0, 2).join(', ') : 'No rounds assigned yet'}
              </span>
            </div>
            <div className="profile-stat">
              <span className="profile-stat-label">Completed evaluations</span>
              <strong>{judge.completedEvaluations}</strong>
              <span className="profile-stat-meta">Submitted marks</span>
            </div>
            <div className="profile-stat">
              <span className="profile-stat-label">Pending evaluations</span>
              <strong>{judge.pendingEvaluations}</strong>
              <span className="profile-stat-meta">
                Across {judge.assignedTeamsCount} {judge.assignedTeamsCount === 1 ? 'team' : 'teams'}
              </span>
            </div>
          </div>
        )}
      </section>

      <div className="profile-columns">
        <section className="card profile-details-card stack">
          <div className="profile-section-head">
            <h3>Profile details</h3>
            <p className="muted">Your registered account information for this hackathon.</p>
          </div>
          <dl className="profile-detail-list">
            {detailItems.map(({key, label, value, Icon}) => (
              <div className="profile-detail-item" key={key}>
                <span className="profile-detail-icon" aria-hidden="true">
                  <Icon size={17} strokeWidth={1.9} />
                </span>
                <div className="profile-detail-copy">
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              </div>
            ))}
          </dl>
        </section>

        <section className="card profile-side-card stack">
          <div className="profile-section-head">
            <h3>Security & quick access</h3>
            <p className="muted">Keep your account secure and jump to your workspace.</p>
          </div>

          <div className="profile-security-box">
            <div className="profile-security-copy">
              <span className="profile-detail-icon" aria-hidden="true">
                <KeyRound size={17} strokeWidth={1.9} />
              </span>
              <div>
                <strong>Account password</strong>
                <p className="muted">Update your password at any time to keep your sign-in protected.</p>
              </div>
            </div>
            <Link className="btn secondary" href="/reset-password">
              Update password
            </Link>
          </div>

          <div className="profile-shortcuts">
            {profile.role === 'participant' && (
              <>
                <Link
                  className="profile-shortcut"
                  href={participant?.teamName ? '/participant/team' : '/participant/register'}
                >
                  <Users size={17} aria-hidden="true" />
                  <span>{participant?.teamName ? 'View my team' : 'Register for hackathon'}</span>
                  <ArrowRight size={15} className="profile-shortcut-arrow" aria-hidden="true" />
                </Link>
                <Link className="profile-shortcut" href="/participant/submissions">
                  <FolderOpen size={17} aria-hidden="true" />
                  <span>My submissions</span>
                  <ArrowRight size={15} className="profile-shortcut-arrow" aria-hidden="true" />
                </Link>
              </>
            )}

            {profile.role === 'judge' && (
              <>
                <Link className="profile-shortcut" href="/judge/rounds">
                  <Layers size={17} aria-hidden="true" />
                  <span>Assigned rounds</span>
                  <ArrowRight size={15} className="profile-shortcut-arrow" aria-hidden="true" />
                </Link>
                <Link className="profile-shortcut" href="/judge/evaluations">
                  <ClipboardCheck size={17} aria-hidden="true" />
                  <span>Open evaluations</span>
                  <ArrowRight size={15} className="profile-shortcut-arrow" aria-hidden="true" />
                </Link>
              </>
            )}

            {profile.role === 'admin' && (
              <>
                <Link className="profile-shortcut" href="/admin/settings">
                  <Shield size={17} aria-hidden="true" />
                  <span>Event settings</span>
                  <ArrowRight size={15} className="profile-shortcut-arrow" aria-hidden="true" />
                </Link>
                <Link className="profile-shortcut" href="/admin/logs">
                  <ClipboardCheck size={17} aria-hidden="true" />
                  <span>Activity logs</span>
                  <ArrowRight size={15} className="profile-shortcut-arrow" aria-hidden="true" />
                </Link>
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
