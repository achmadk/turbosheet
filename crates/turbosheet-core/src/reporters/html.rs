//! Standalone HTML reporter.

use crate::reporter::Reporter;
use crate::reporters::{display_name, format_duration, format_log, summary_line, Collected};
use crate::result::{RunSummary, TestResult, TestStep};

#[derive(Debug, Default)]
pub struct HtmlReporter {
    collected: Collected,
}

impl Reporter for HtmlReporter {
    fn on_test_result(&mut self, result: &TestResult) {
        self.collected.push(result);
    }

    fn on_complete(&mut self, summary: &RunSummary) {
        self.collected.complete(summary);
    }

    fn render(&self) -> String {
        let summary = self.collected.summary();
        let mut output = String::new();

        output.push_str("<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n");
        output.push_str("<meta charset=\"utf-8\">\n");
        output
            .push_str("<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n");
        output.push_str("<title>TurboSheet report</title>\n");
        output.push_str("<style>");
        output.push_str(
            "body{font-family:ui-sans-serif,system-ui,sans-serif;margin:2rem;color:#111}\
             table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:.4rem .6rem;border-bottom:1px solid #ddd}\
             .passed{color:#176b2c}.failed,.timedOut,.interrupted{color:#a11}.skipped,.fixme,.expectedFailure{color:#666}.flaky{color:#8a5a00}\
             pre{background:#f6f6f6;padding:.75rem;overflow:auto;white-space:pre-wrap}\
             .steps{margin:.5rem 0 0;padding-left:1.2rem}.step-duration{color:#666;font-size:.85em}\
             .annotations{color:#555;font-style:italic}\
             .summary{color:#444}",
        );
        output.push_str("</style>\n</head>\n<body>\n");
        output.push_str("<h1>TurboSheet report</h1>\n");
        output.push_str(&format!(
            "<p class=\"summary\">{}</p>\n",
            html_escape(&summary_line(&summary))
        ));

        output.push_str("<table>\n<thead><tr><th>Outcome</th><th>Test</th><th>File</th><th>Duration</th></tr></thead>\n<tbody>\n");
        for result in &self.collected.results {
            output.push_str(&format!(
                "<tr class=\"{}\"><td>{}</td><td>{}</td><td>{}</td><td>{}</td></tr>\n",
                result.outcome.as_str(),
                result.outcome.as_str(),
                html_escape(&display_name(result)),
                html_escape(&result.file),
                format_duration(result.duration_ms)
            ));
        }
        output.push_str("</tbody>\n</table>\n");

        let detailed: Vec<&TestResult> = self
            .collected
            .results
            .iter()
            .filter(|result| {
                result.error.is_some()
                    || !result.logs.is_empty()
                    || !result.steps.is_empty()
                    || !result.annotations.is_empty()
            })
            .collect();
        if !detailed.is_empty() {
            output.push_str("<section class=\"details\">\n<h2>Details</h2>\n");
            for result in detailed {
                output.push_str(&format!(
                    "<article class=\"result {}\">\n<h3>{}</h3>\n",
                    result.outcome.as_str(),
                    html_escape(&display_name(result))
                ));
                output.push_str(&format!(
                    "<p class=\"meta\">{} &middot; {} &middot; {}</p>\n",
                    result.outcome.as_str(),
                    html_escape(&result.file),
                    format_duration(result.duration_ms)
                ));
                if !result.annotations.is_empty() {
                    let annotations: Vec<String> = result
                        .annotations
                        .iter()
                        .map(|annotation| match &annotation.description {
                            Some(description) if !description.is_empty() => {
                                format!("{}: {}", annotation.annotation_type, description)
                            }
                            _ => annotation.annotation_type.clone(),
                        })
                        .collect();
                    output.push_str(&format!(
                        "<p class=\"annotations\">{}</p>\n",
                        html_escape(&annotations.join(", "))
                    ));
                }
                if !result.steps.is_empty() {
                    render_steps(&mut output, &result.steps);
                }
                if let Some(error) = &result.error {
                    output.push_str(&format!(
                        "<pre class=\"error\">{}</pre>\n",
                        html_escape(&error.message)
                    ));
                    if let Some(stack) = &error.stack {
                        output.push_str(&format!(
                            "<pre class=\"stack\">{}</pre>\n",
                            html_escape(stack)
                        ));
                    }
                }
                if !result.logs.is_empty() {
                    let logs: Vec<String> = result.logs.iter().map(format_log).collect();
                    output.push_str(&format!(
                        "<pre class=\"logs\">{}</pre>\n",
                        html_escape(&logs.join("\n"))
                    ));
                }
                output.push_str("</article>\n");
            }
            output.push_str("</section>\n");
        }

        output.push_str("</body>\n</html>\n");
        output
    }
}

fn render_steps(output: &mut String, steps: &[TestStep]) {
    output.push_str("<ul class=\"steps\">\n");
    for step in steps {
        output.push_str(&format!(
            "<li class=\"step\">{} <span class=\"step-duration\">{}</span>",
            html_escape(&step.title),
            format_duration(step.duration_ms)
        ));
        if let Some(error) = &step.error {
            output.push_str(&format!(
                "<pre class=\"error\">{}</pre>",
                html_escape(&error.message)
            ));
        }
        if !step.steps.is_empty() {
            render_steps(output, &step.steps);
        }
        output.push_str("</li>\n");
    }
    output.push_str("</ul>\n");
}

pub fn html_escape(text: &str) -> String {
    let mut escaped = String::with_capacity(text.len());
    for character in text.chars() {
        match character {
            '&' => escaped.push_str("&amp;"),
            '<' => escaped.push_str("&lt;"),
            '>' => escaped.push_str("&gt;"),
            '"' => escaped.push_str("&quot;"),
            '\'' => escaped.push_str("&#39;"),
            _ => escaped.push(character),
        }
    }
    escaped
}
