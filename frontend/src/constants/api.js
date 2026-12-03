export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;

export const ENDPOINTS = {
  // Đăng nhập admin
  LOGIN: `${API_BASE_URL}/auth/login`,

  // Tiện ích upload & media
  UPLOAD_IMAGE: `${API_BASE_URL}/img/url-upload`,
  GET_MEDIA: `${API_BASE_URL}/media/get`,
  ACTION_MEDIA: `${API_BASE_URL}/media/action`,

  // Sự kiện
  GET_EVENT: `${API_BASE_URL}/event/get-list`,
  CREATE_EVENT: `${API_BASE_URL}/event/create`,
  GET_EVENT_DETAIL: `${API_BASE_URL}/event/get-detail`,
  UPDATE_EVENT: `${API_BASE_URL}/event/update`,
  GET_TICKET: `${API_BASE_URL}/event/get-ticket`,
  UPDATE_TICKET: `${API_BASE_URL}/event/update-ticket`,
  UPDATE_INVITE: `${API_BASE_URL}/event/update-invite`,
  UPDATE_PARTICIPANT: `${API_BASE_URL}/event/update-participant`,
  INVITE_QUEUE: `${API_BASE_URL}/event/invite-queue`,
  ADD_GUESTS: `${API_BASE_URL}/event/add-guests`,
  UPDATE_TICKET_INFO: `${API_BASE_URL}/event/update-ticket-info`,
  UPDATE_LED_SCREEN: `${API_BASE_URL}/event/update-led-screen`,
  IMPORT_PARTICIPANTS: `${API_BASE_URL}/event/import-participants`,
  DELETE_TICKETS: `${API_BASE_URL}/event/delete-tickets`
};
