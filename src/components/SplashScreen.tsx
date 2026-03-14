import { ClipnovaLogo } from './icons/ClipnovaLogo';
import './SplashScreen.css';

interface SplashScreenProps {
    visible: boolean;
}

export function SplashScreen({ visible }: SplashScreenProps) {
    return (
        <div className={`splash-screen ${!visible ? 'splash-screen--hidden' : ''}`}>
            <div className="splash-screen__logo">
                <ClipnovaLogo size={80} />
                <div className="splash-screen__ring" />
                <div className="splash-screen__ring splash-screen__ring--outer" />
            </div>
            <div className="splash-screen__title">CLIPNOVA</div>
            <div className="splash-screen__dots">
                <div className="splash-screen__dot" />
                <div className="splash-screen__dot" />
                <div className="splash-screen__dot" />
            </div>
        </div>
    );
}
