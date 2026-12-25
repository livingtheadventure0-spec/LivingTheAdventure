import Event from '../Event/Event';
import Slider from '../Slider/Slider';

function MainPage({ heroType, tab, heroContent, favourites, onToggleFavourite }) {
    return (
        <div>
            <Slider
                heroContent={heroContent}
                favourites={favourites}
                onToggleFavourite={onToggleFavourite}
            />
            <Event heroType={heroType} tab={tab} />
        </div>
    );
}

export default MainPage;