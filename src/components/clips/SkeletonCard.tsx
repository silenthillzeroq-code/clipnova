import './SkeletonCard.css';

export function SkeletonCard() {
    return (
        <div className="skeleton-card">
            <div className="skeleton-card__header">
                <div className="skeleton skeleton--circle" />
                <div className="skeleton skeleton--badge" />
                <div className="skeleton skeleton--time" style={{ marginLeft: 'auto' }} />
            </div>
            <div className="skeleton-card__body">
                <div className="skeleton skeleton--line skeleton--line-full" />
                <div className="skeleton skeleton--line skeleton--line-3/4" />
                <div className="skeleton skeleton--line skeleton--line-half" />
            </div>
            <div className="skeleton-card__footer">
                <div className="skeleton skeleton--tag" />
                <div className="skeleton skeleton--tag" />
            </div>
        </div>
    );
}
