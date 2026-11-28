import type { ConfirmedResponse } from '../communication/types';

interface Props {
  response: ConfirmedResponse | null;
  onClear: () => void;
}

export function ResponseDisplay({ response, onClear }: Props) {
  return (
    <section className="response" aria-label="Confirmed response">
      <div role="status" aria-live="polite" className="response-text" data-empty={response === null}>
        {response ? response.option.label : 'Waiting for an answer'}
      </div>
      {response && (
        <p className="response-meta">
          Answer registered ({response.source === 'manual' ? 'tap, test mode' : 'gaze'})
          <button type="button" className="link-button" onClick={onClear}>Clear answer</button>
        </p>
      )}
    </section>
  );
}
