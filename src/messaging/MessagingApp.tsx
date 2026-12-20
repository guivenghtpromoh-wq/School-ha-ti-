import React from 'react';
import { useNavigate } from 'react-router-dom';
import MessagesApp from '../features/messages/MessagesApp';

/**
 * Standalone School Haïti Messages sub-application.
 * Shares the authenticated School Haïti session and global call/toast providers.
 * The interface is the redesigned School Haïti Messages (features/messages); every
 * messaging capability (E2EE, groups, invitations, encrypted attachments, group
 * calls, push) comes from the existing School Haïti API, nothing is simulated.
 * The previous MessagingCenter component is kept in the codebase but no longer mounted.
 */
const MessagingApp: React.FC = () => {
  const navigate = useNavigate();
  return <MessagesApp onExit={() => navigate('/')} />;
};

export default MessagingApp;
