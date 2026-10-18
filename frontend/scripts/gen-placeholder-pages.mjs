// One-off generator for scaffolding-pass placeholder pages. Not part of the app
// build; run manually if the route manifest below ever needs to be regenerated.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const root = join(import.meta.dirname, '..', 'src', 'pages');

// [file path relative to src/pages, component name, title, description]
const pages = [
  // Public
  [
    'public/Home.tsx',
    'Home',
    'Find opportunities to volunteer',
    'Search by location, date, team size and activity.',
  ],
  ['public/OpportunitiesSearch.tsx', 'OpportunitiesSearch', 'Volunteering opportunities'],
  ['public/OpportunityDetail.tsx', 'OpportunityDetail', 'Opportunity details'],
  ['public/OrganisationProfile.tsx', 'OrganisationProfile', 'Organisation profile'],
  ['public/SignIn.tsx', 'SignIn', 'Sign in'],
  ['public/Register.tsx', 'Register', 'Create an account'],
  ['public/ForgotPassword.tsx', 'ForgotPassword', 'Forgot your password?'],
  ['public/ResetPassword.tsx', 'ResetPassword', 'Reset your password'],
  ['public/VerifyEmail.tsx', 'VerifyEmail', 'Verify your email'],

  // Volunteer
  ['volunteer/Dashboard.tsx', 'Dashboard', 'Your dashboard'],
  ['volunteer/Profile.tsx', 'Profile', 'Your profile'],
  ['volunteer/AvailabilityPosts.tsx', 'AvailabilityPosts', 'Your availability posts'],
  ['volunteer/NewAvailabilityPost.tsx', 'NewAvailabilityPost', 'Post your availability'],
  ['volunteer/EditAvailabilityPost.tsx', 'EditAvailabilityPost', 'Edit availability post'],
  ['volunteer/Bookings.tsx', 'Bookings', 'Your bookings'],
  ['volunteer/UpcomingBookings.tsx', 'UpcomingBookings', 'Upcoming bookings'],
  ['volunteer/History.tsx', 'History', 'Your volunteering history'],
  ['volunteer/Invitations.tsx', 'Invitations', 'Your invitations'],
  ['volunteer/Messages.tsx', 'Messages', 'Messages'],
  ['volunteer/MessageThread.tsx', 'MessageThread', 'Conversation'],
  ['volunteer/SavedOpportunities.tsx', 'SavedOpportunities', 'Saved opportunities'],
  ['volunteer/SavedOrganisations.tsx', 'SavedOrganisations', 'Saved organisations'],
  ['volunteer/SavedSearches.tsx', 'SavedSearches', 'Saved searches'],
  ['volunteer/Notifications.tsx', 'Notifications', 'Notifications'],
  ['volunteer/MyReviews.tsx', 'MyReviews', 'Your reviews'],
  ['volunteer/AccountSecurity.tsx', 'AccountSecurity', 'Security settings'],
  ['volunteer/AccountNotifications.tsx', 'AccountNotifications', 'Notification settings'],

  // Organisation
  ['org/OrgDashboard.tsx', 'OrgDashboard', 'Organisation dashboard'],
  ['org/OrgProfile.tsx', 'OrgProfile', 'Organisation profile'],
  ['org/OrgVerification.tsx', 'OrgVerification', 'Verification'],
  ['org/OrgMembers.tsx', 'OrgMembers', 'Members'],
  ['org/OrgOpportunities.tsx', 'OrgOpportunities', 'Opportunities'],
  ['org/OrgNewOpportunity.tsx', 'OrgNewOpportunity', 'New opportunity'],
  ['org/OrgEditOpportunity.tsx', 'OrgEditOpportunity', 'Edit opportunity'],
  ['org/OrgOpportunitySlots.tsx', 'OrgOpportunitySlots', 'Opportunity slots'],
  ['org/OrgBookings.tsx', 'OrgBookings', 'Bookings'],
  ['org/OrgTeams.tsx', 'OrgTeams', 'Teams'],
  ['org/OrgVolunteers.tsx', 'OrgVolunteers', 'Volunteers'],
  ['org/OrgInvitations.tsx', 'OrgInvitations', 'Invitations'],
  ['org/OrgReviews.tsx', 'OrgReviews', 'Reviews'],
  ['org/OrgFreshness.tsx', 'OrgFreshness', 'Listing freshness'],
  ['org/OrgMedia.tsx', 'OrgMedia', 'Media library'],

  // Admin
  ['admin/AdminHome.tsx', 'AdminHome', 'Admin'],
  ['admin/AdminOrganisations.tsx', 'AdminOrganisations', 'Organisations'],
  ['admin/AdminOpportunities.tsx', 'AdminOpportunities', 'Opportunities'],
  ['admin/AdminAvailabilityPosts.tsx', 'AdminAvailabilityPosts', 'Availability posts'],
  ['admin/AdminMedia.tsx', 'AdminMedia', 'Media'],
  ['admin/AdminReports.tsx', 'AdminReports', 'Reports'],
  ['admin/AdminReviews.tsx', 'AdminReviews', 'Reviews'],
  ['admin/AdminUsers.tsx', 'AdminUsers', 'Users'],

  // Misc / error states
  ['misc/NotFound.tsx', 'NotFound', 'Page not found', 'The page you were looking for does not exist.'],
  ['misc/Forbidden.tsx', 'Forbidden', "You don't have access to this page"],
  [
    'misc/SuspendedNotice.tsx',
    'SuspendedNotice',
    'Your account is suspended',
    'Contact support if you believe this is a mistake.',
  ],
];

for (const [relPath, componentName, title, description] of pages) {
  const filePath = join(root, relPath);
  mkdirSync(dirname(filePath), { recursive: true });
  const depth = relPath.split('/').length; // e.g. public/Home.tsx -> 2
  const importPrefix = '../'.repeat(depth);
  const content = `import { PlaceholderPage } from '${importPrefix}PlaceholderPage';

export default function ${componentName}() {
  return <PlaceholderPage title="${title}"${description ? ` description="${description}"` : ''} />;
}
`;
  writeFileSync(filePath, content);
}

console.log(`Generated ${pages.length} placeholder pages.`);
