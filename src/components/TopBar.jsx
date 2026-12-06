import { useAuth } from '../auth.jsx';

export default function TopBar() {
  const { user, logout } = useAuth();
  return (
    <header className="topbar">
      <div className="brand">
        <img src="/icons/icon-192.png" alt="" />
        <span><b>UNA</b><em>MOVE</em></span>
      </div>
      <div className="topbar-right">
        <span className={`role-chip ${user.role}`}>{{ rider: 'Rider', admin: 'Admin', customer: 'Customer' }[user.role]}</span>
        <button className="link-btn" onClick={logout}>Log out</button>
      </div>
    </header>
  );
}
