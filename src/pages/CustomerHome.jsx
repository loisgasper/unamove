import { useAuth } from '../auth.jsx';
import TopBar from '../components/TopBar.jsx';
import InstallBanner from '../components/InstallBanner.jsx';

export default function CustomerHome() {
  const { user } = useAuth();
  return (
    <div className="page">
      <TopBar />
      <main className="content">
        <h2 className="greet">Hi, {user.name.split(' ')[0]}! 👋</h2>
        <p className="muted">What do you need bought today?</p>

        <button className="btn btn-big" disabled>
          + Book a Pasabuy
          <small>Coming in the next update</small>
        </button>

        <section className="card">
          <h3>How fares work</h3>
          <ul className="fare-list">
            <li><span>Base fare (first 4 km to the store)</span><b>₱40</b></li>
            <li><span>Every extra km</span><b>+₱10</b></li>
            <li><span>Every additional store</span><b>+₱20</b></li>
          </ul>
          <p className="muted small">Pay by Cash on Delivery or GCash.</p>
        </section>

        <section className="card">
          <h3>My orders</h3>
          <p className="muted">No orders yet.</p>
        </section>
      </main>
      <InstallBanner />
    </div>
  );
}
