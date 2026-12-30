//! Finds wallpapers on the Steam Workshop. Needs no account or key: the public Workshop page
//! says which wallpapers match, and Steam's open web service gives the details of each.

use std::sync::LazyLock;
use std::time::Duration;

use serde::Serialize;
use serde_json::Value;
use ureq::Agent;
use ureq::tls::{TlsConfig, TlsProvider};

const APP: u64 = 431960;
const PAGE: &str = "https://steamcommunity.com/workshop/browse/";
const DETAILS: &str =
    "https://api.steampowered.com/ISteamRemoteStorage/GetPublishedFileDetails/v1/";

#[derive(Debug, Serialize)]
pub struct Found {
    id: String,
    title: String,
    preview: String,
    about: String,
    tags: Vec<String>,
    /// How many people are subscribed to it now.
    subscribers: u64,
}

/// How to sort: Steam's name for it, and over how many days.
fn order(sort: &str, text: &str) -> (&'static str, &'static str) {
    match sort {
        "week" => ("trend", "7"),
        "month" => ("trend", "30"),
        "year" => ("trend", "365"),
        "new" => ("mostrecent", ""),
        "updated" => ("lastupdated", ""),
        "subscribers" => ("totaluniquesubscribers", ""),
        _ if text.is_empty() => ("trend", "7"),
        _ => ("textsearch", ""),
    }
}

/// One page of results. Pages count from 1. With another or no `sort`, the best matches come
/// first, or what is popular now when there is no text.
pub fn search(text: &str, sort: &str, page: u32, no_anime: bool) -> Result<Vec<Found>, String> {
    search_at(PAGE, DETAILS, text, sort, page, no_anime).map_err(|e| {
        eprintln!("workshop search: {e}");
        "Steam's Workshop can't be reached right now. Try again in a moment.".into()
    })
}

fn search_at(
    page_url: &str,
    details_url: &str,
    text: &str,
    sort: &str,
    page: u32,
    no_anime: bool,
) -> Result<Vec<Found>, ureq::Error> {
    let (by, days) = order(sort, text);
    // Kept, so a next search can use the connection that is already open.
    static AGENT: LazyLock<Agent> = LazyLock::new(|| {
        let tls = TlsConfig::builder().provider(TlsProvider::NativeTls).build();
        let limit = Some(Duration::from_secs(20));
        Agent::config_builder().timeout_global(limit).tls_config(tls).build().into()
    });
    let agent = &*AGENT;
    let mut request = agent
        .get(page_url)
        .query("appid", APP.to_string())
        .query("section", "readytouseitems")
        .query("browsesort", by)
        .query("days", days)
        .query("searchtext", text)
        .query("excludedtags[]", "Mature")
        .query("excludedtags[]", "Questionable")
        .query("p", page.to_string());
    if no_anime {
        request = request.query("excludedtags[]", "Anime");
    }
    let html = request
        .call()?
        .body_mut()
        .read_to_string()?;
    let ids = ids_in(&html);
    if ids.is_empty() {
        return Ok(Vec::new());
    }
    let mut form = vec![("itemcount".to_string(), ids.len().to_string())];
    form.extend(ids.iter().enumerate().map(|(i, id)| (format!("publishedfileids[{i}]"), id.clone())));
    let json = agent.post(details_url).send_form(form)?.body_mut().read_to_string()?;
    Ok(read_details(&serde_json::from_str(&json).unwrap_or_default()))
}

/// The wallpapers a page links to, in order. It only looks at the links, so it keeps working
/// when Steam changes how the page looks.
fn ids_in(html: &str) -> Vec<String> {
    let html = html.replace("\\/", "/");
    let mut ids = Vec::new();
    for rest in html.split("/filedetails/?id=").skip(1) {
        let id: String = rest.chars().take_while(char::is_ascii_digit).collect();
        if !id.is_empty() && !ids.contains(&id) {
            ids.push(id);
        }
    }
    ids.truncate(50);
    ids
}

fn read_details(json: &Value) -> Vec<Found> {
    let text = |v: &Value| v.as_str().unwrap_or_default().trim().to_string();
    let items = json["response"]["publishedfiledetails"].as_array();
    items
        .into_iter()
        .flatten()
        .filter(|i| i["result"] == 1 && i["consumer_app_id"] == APP)
        .map(|i| Found {
            id: text(&i["publishedfileid"]),
            title: text(&i["title"]),
            preview: text(&i["preview_url"]),
            about: plain(&text(&i["description"])),
            tags: i["tags"].as_array().into_iter().flatten().map(|t| text(&t["tag"])).collect(),
            subscribers: i["subscriptions"].as_u64().unwrap_or(0),
        })
        .collect()
}

/// Descriptions have marks like [b] and [url=...]. This leaves the words, and only the start.
fn plain(text: &str) -> String {
    let mut out = String::new();
    let mut depth = 0;
    for c in text.chars() {
        match c {
            '[' => depth += 1,
            ']' if depth > 0 => depth -= 1,
            _ if depth == 0 => out.push(c),
            _ => {}
        }
    }
    out.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(300).collect()
}

#[cfg(test)]
mod tests {
    use std::io::{Read, Write};
    use std::net::TcpListener;

    use super::*;

    const HTML: &str = r#"<a href="https://steamcommunity.com/sharedfiles/filedetails/?id=11&searchtext=x">
        <a href="https://steamcommunity.com/sharedfiles/filedetails/?id=11">
        {"url":"https:\/\/steamcommunity.com\/sharedfiles\/filedetails\/?id=22"} filedetails/?id="#;

    #[test]
    fn a_search_gives_the_details_of_each_result() {
        let server = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = format!("http://{}/", server.local_addr().unwrap());
        let asked = std::thread::spawn(move || {
            let json = r#"{"response":{"publishedfiledetails":[
                {"publishedfileid":"11","result":1,"consumer_app_id":431960,"title":"Whale",
                 "preview_url":"https://images.steamusercontent.com/a/","description":"[b]Big[/b]\n whale",
                 "tags":[{"tag":"Nature"}],"subscriptions":1500},
                {"publishedfileid":"22","result":9}]}}"#;
            [HTML, json].map(|body| {
                let (mut stream, _) = server.accept().unwrap();
                let mut buffer = [0; 4096];
                let mut request = String::new();
                while !request.contains("22&") && !request.ends_with("\r\n\r\n") && !request.ends_with("=22") {
                    let n = stream.read(&mut buffer).unwrap();
                    request += &String::from_utf8_lossy(&buffer[..n]);
                    if request.starts_with("POST") && request.ends_with("\r\n\r\n") {
                        let n = stream.read(&mut buffer).unwrap();
                        request += &String::from_utf8_lossy(&buffer[..n]);
                    }
                }
                let head = format!("HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len());
                stream.write_all((head + body).as_bytes()).unwrap();
                request
            })
        });
        let found = search_at(&address, &address, "blue whale", "year", 2, true).unwrap();
        let [page, details] = asked.join().unwrap();
        assert!(page.contains("searchtext=blue%20whale") && page.contains("p=2"), "{page}");
        assert!(page.contains("=Anime"), "{page}");
        assert!(page.contains("browsesort=trend&days=365"), "{page}");
        assert!(details.contains("itemcount=2") && details.contains("=22"), "{details}");
        assert_eq!(found.len(), 1);
        assert_eq!((found[0].title.as_str(), found[0].about.as_str()), ("Whale", "Big whale"));
        assert_eq!(found[0].tags, ["Nature"]);
        assert_eq!(found[0].subscribers, 1500);
    }

    #[test]
    fn no_results_is_not_an_error() {
        assert!(ids_in("<p>No items matching your search criteria were found.</p>").is_empty());
        assert!(read_details(&Value::Null).is_empty());
    }
}
