import { Link } from 'react-router-dom';

export default function Footer() {
  return (
    <footer className="footer">
      <div className="container footer-inner">
        <div>
          <strong className="logo">
            MAISON <span>ROUGE</span>
          </strong>
          <p>Premium leather bags for women and men, curated from the world's best ateliers.</p>
          <p><Link className="footer-link" to="/terms">Terms &amp; curation disclosure</Link></p>
        </div>
        <p className="muted">© {new Date().getFullYear()} Maison Rouge. Brand names and trademarks belong to their respective owners. Curated items are purchased from official brand stores on your behalf.</p>
      </div>
    </footer>
  );
}
