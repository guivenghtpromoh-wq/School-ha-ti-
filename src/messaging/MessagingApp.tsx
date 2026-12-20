import React from 'react';
import { useNavigate } from 'react-router-dom';
import MessagingCenter from '../components/messaging/MessagingCenter';

/**
 * Standalone School Haïti Messaging sub-application.
 * Shares the authenticated School Haïti session and global call/toast providers,
 * but owns its full-screen route and navigation surface independently of CampusLink.
 */
const MessagingApp: React.FC = () => {
  const navigate = useNavigate();
  return <MessagingCenter onExit={() => navigate('/')} />;
};

export default MessagingApp;
