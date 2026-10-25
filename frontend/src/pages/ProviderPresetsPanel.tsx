import { useState } from 'react'
import { providerCategories, providerPresets } from '../providerPresets'

export default function ProviderPresetsPanel() {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const search = query.trim().toLocaleLowerCase('de')
  const visible = providerPresets.filter(
    (provider) =>
      (!category || provider.category === category) &&
      [provider.name, provider.category, provider.description, provider.authentication, provider.note]
        .join(' ')
        .toLocaleLowerCase('de')
        .includes(search),
  )

  return (
    <section aria-labelledby="provider-presets-heading">
      <h2 id="provider-presets-heading">Reale Anbieter vorbereiten</h2>
      <p>
        Für Stripe, Cal.com und Svix lässt sich ein signaturgeprüfter Event-Zugang einrichten. Weitere
        Anbieter und ausgehende Aktionen benötigen noch eigene Adapter und Zugangsdaten. Der tatsächliche
        Empfangsstatus steht bei den Event-Zugängen.
      </p>
      <div className="integration-grid">
        <label>
          Anbieter suchen
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Name, Funktion oder Anmeldung"
          />
        </label>
        <label>
          Bereich
          <select value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="">Alle Bereiche</option>
            {providerCategories.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p role="status">
        {visible.length} von {providerPresets.length} Anbietern
      </p>
      <div className="integration-grid">
        {visible.map((provider) => (
          <article className="card" key={provider.id}>
            <p className="muted">{provider.category}</p>
            <h3>{provider.name}</h3>
            <span className="integration-status">Anbietervorlage</span>
            <p>{provider.description}</p>
            <details>
              <summary>Einrichtung vorbereiten</summary>
              <p>
                <strong>Anmeldung:</strong> {provider.authentication}
              </p>
              <ul>
                {provider.requirements.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <p>{provider.note}</p>
              <a href={provider.docs} target="_blank" rel="noopener noreferrer">
                Offizielle Dokumentation zu {provider.name}
              </a>
            </details>
          </article>
        ))}
      </div>
      {visible.length === 0 && <p>Kein passender Anbieter. Suchbegriff oder Bereich ändern.</p>}
      <p className="muted">Recherche vom 05.10.2026. Zugangsdaten werden hier noch nicht erfasst.</p>
    </section>
  )
}
