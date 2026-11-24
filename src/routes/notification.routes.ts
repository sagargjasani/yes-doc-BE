import { Router } from 'express';
import {
  getNotifications,
  getUnreadCount,
  markAsRead,
  markAllAsRead,
  deleteNotification,
  clearAllNotifications,
} from '../controllers/notification.controller';
import { requireAuth } from '../middlewares/auth.middleware';
import { requireSelectedCompanyFromStaff } from '../middlewares/company.middleware';

const router = Router();

router.use(requireAuth);

// Staff see and act on the notifications of their Selected Company; a Candidate, on their own.
// One notification, by id, is acted on whatever the Company.
router.get('/', requireSelectedCompanyFromStaff, getNotifications);
router.get('/unread-count', requireSelectedCompanyFromStaff, getUnreadCount);
router.patch('/read-all', requireSelectedCompanyFromStaff, markAllAsRead);
router.patch('/:id/read', markAsRead);
router.delete('/clear-all', requireSelectedCompanyFromStaff, clearAllNotifications);
router.delete('/:id', deleteNotification);

export default router;
