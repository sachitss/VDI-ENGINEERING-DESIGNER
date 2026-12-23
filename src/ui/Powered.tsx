import bimdas from '../assets/bimdas.png';
import teamNepal from '../assets/team-nepal.png';

/** Logos in the order they are shown; the report uses the same. */
export const LOGOS = [bimdas, teamNepal];

export function Powered() {
  return (
    <div className="powered">
      <span>Powered by</span>
      <div><img src={bimdas} alt="BIMDAS" /><img src={teamNepal} alt="Ing.-Büro Sachit Shrestha, Team Nepal Solutions" /></div>
    </div>
  );
}
