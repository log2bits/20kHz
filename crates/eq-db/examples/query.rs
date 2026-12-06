//! Tries the packed database from the command line.
//! cargo run --release -p eq-db --example query -- <db dir> search <words...>
//! cargo run --release -p eq-db --example query -- <db dir> similar <words...>

use std::time::Instant;

use eq_db::blob::CurveBlob;
use eq_db::catalog::Catalog;
use eq_db::search::SearchIndex;
use eq_db::similar::Shapes;

fn main() {
	let arguments: Vec<String> = std::env::args().skip(1).collect();
	let dir = std::path::Path::new(&arguments[0]);
	let started = Instant::now();
	let catalog = Catalog::from_zstd(&std::fs::read(dir.join("catalog.json.zst")).unwrap()).unwrap();
	let shapes = Shapes::from_zstd(&std::fs::read(dir.join("shapes.bin.zst")).unwrap()).unwrap();
	let mut blob = CurveBlob::parse(std::fs::read(dir.join("curves.bin")).unwrap()).unwrap();
	let index = SearchIndex::new(&catalog);
	println!("loaded in {:?}", started.elapsed());
	let query = arguments[2..].join(" ");
	let started = Instant::now();
	let found = index.search(&query, 12, |_| true);
	println!("search {:?} in {:?}", query, started.elapsed());
	let by_product = catalog.measurements_by_product();
	let first_curves = catalog.first_curves();
	match arguments[1].as_str() {
		"search" => {
			for product in found {
				let measurements = &by_product[product];
				let sites: Vec<&str> =
					measurements.iter().map(|&m| catalog.sites[catalog.measurements.site[m as usize] as usize].name.as_str()).collect();
				println!(
					"  {} [{:?}] {} measurements: {}",
					catalog.product_name(product),
					catalog.products[product].category,
					measurements.len(),
					sites.join(", ")
				);
			}
		}
		"similar" => {
			let Some(&product) = found.first() else { return };
			println!("like {}", catalog.product_name(product));
			let started = Instant::now();
			let matches = shapes.nearest(&catalog, product, 10);
			println!("  nearest in {:?}", started.elapsed());
			for found in matches {
				println!("  {:.2} dB  {}", found.distance_db, catalog.product_name(found.product));
			}
		}
		"curve" => {
			let Some(&product) = found.first() else { return };
			let measurement = by_product[product][0] as usize;
			let started = Instant::now();
			let curve = blob.curve(first_curves[measurement] as usize).unwrap();
			println!("{} first curve decoded in {:?}: {:?}", catalog.product_name(product), started.elapsed(), &curve[..8]);
		}
		_ => println!("search, similar or curve"),
	}
}
