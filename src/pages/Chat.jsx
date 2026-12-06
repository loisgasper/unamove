import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { getSocket, useSocketEvent } from '../socket.js';

const QUICK = {
  rider: ['Nasa store na po ako.', 'Out of stock po. Ano po ang papalit?', 'Pauwi na po ako dala ang order.', 'Nandito na po ako sa labas.'],
  customer: ['Salamat po!', 'Okay lang po ang kapalit.', 'Nasa gate po ako.', 'Pakitawagan na lang po ako.'],
};

const timeOf = (s) => new Date(s.replace(' ', 'T') + 'Z').toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' });

export default function Chat() {
  const { id } = useParams();
  const { token, user } = useAuth();
  const navigate = useNavigate();
  const [order, setOrder] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const bottom = useRef(null);

  useEffect(() => {
    sessionStorage.removeItem(`unamove.unread.${id}`);
    api(`/orders/${id}`, { token }).then((d) => setOrder(d.order)).catch((e) => setError(e.message));
    api(`/orders/${id}/messages`, { token }).then((d) => setMessages(d.messages)).catch(() => {});
  }, [id, token]);

  useSocketEvent('chat:message', useCallback((m) => {
    if (m.orderId === +id) setMessages((list) => (list.some((x) => x.id === m.id) ? list : [...list, m]));
  }, [id]));

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' });
  }, [messages.length]);

  function send(body) {
    const msg = body.trim();
    if (!msg) return;
    setError('');
    getSocket(token).timeout(8000).emit('chat:send', { orderId: +id, body: msg }, (err, res) => {
      if (err) return setError('Message not sent. Check your connection and try again.');
      if (res?.error) return setError(res.error);
      setMessages((list) => (list.some((x) => x.id === res.message.id) ? list : [...list, res.message]));
    });
    setText('');
  }

  const other = order && (order.customer.id === user.id ? order.rider : order.customer);
  const closed = order && !['accepted', 'buying', 'on_the_way', 'delivered'].includes(order.status);

  return (
    <div className="chat-page">
      <header className="subbar">
        <button className="icon-btn light" aria-label="Back" onClick={() => navigate(`/orders/${id}`)}>←</button>
        <div className="chat-title">
          <strong>{other?.name || 'Chat'}</strong>
          <small>Order #{id}{user.role === 'customer' ? ' · your rider' : ' · customer'}</small>
        </div>
        {other?.phone && <a className="icon-btn light" href={`tel:${other.phone}`} aria-label="Call">📞</a>}
      </header>

      <main className="chat-list">
        {messages.length === 0 && <p className="muted center small">No messages yet. Say hi! 👋</p>}
        {messages.map((m) => (
          <div key={m.id} className={`bubble ${m.senderId === user.id ? 'me' : 'them'}`}>
            <span>{m.body}</span>
            <small>{timeOf(m.createdAt)}</small>
          </div>
        ))}
        <div ref={bottom} />
      </main>

      <footer className="chat-foot">
        {error && <p className="error">{error}</p>}
        {!closed && (
          <>
            <div className="quick-row">
              {QUICK[user.role].map((q) => <button key={q} className="chip" onClick={() => send(q)}>{q}</button>)}
            </div>
            <form className="chat-form" onSubmit={(e) => { e.preventDefault(); send(text); }}>
              <input placeholder="Type a message…" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} enterKeyHint="send" />
              <button className="btn btn-sm" disabled={!text.trim()}>Send</button>
            </form>
          </>
        )}
      </footer>
    </div>
  );
}
