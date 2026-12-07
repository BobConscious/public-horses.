import { MapPin } from 'lucide-react';
import { arrivalPinUrl } from '../../shared/venues.js';
import { Button } from './controls.jsx';
import './venue-media.css';

export function GreeterMedia({ media, hostName }) {
  if (!media) return null;
  if (media.kind === 'video') return <video className="greeter-clip" src={media.url} controls playsInline
    preload="metadata" aria-label={`Greeting from ${hostName ?? media.hostName}`} />;
  return <img className="greeter-portrait" src={media.url} alt={media.alt} width="88" height="88" />;
}

export function VenueArrival({ venue, welcome }) {
  return <section className="venue-arrival" aria-label="Arrival details">
    <div>
      <h2>{venue.name}</h2>
      <p>{welcome.entrance}</p>
      <p><strong>Wear</strong> {welcome.wear}</p>
      <Button href={arrivalPinUrl(venue.pin)} variant="outline" target="_blank" rel="noopener noreferrer">
        <MapPin size={16} aria-hidden="true" /> Open arrival pin
      </Button>
    </div>
    <img src={venue.doorway.url} alt={venue.doorway.alt} loading="lazy" decoding="async" />
  </section>;
}
