import { useEffect } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './auth.jsx';

let socket = null;
let socketToken = null;

export function getSocket(token) {
  if (socket && socketToken === token) return socket;
  socket?.disconnect();
  socketToken = token;
  socket = io({ auth: { token } });
  return socket;
}

/** Subscribe to a server event while the component is on screen. */
export function useSocketEvent(event, handler) {
  const { token } = useAuth();
  useEffect(() => {
    if (!token) return;
    const s = getSocket(token);
    s.on(event, handler);
    return () => s.off(event, handler);
  }, [token, event, handler]);
}
