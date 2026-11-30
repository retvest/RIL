class Ril < Formula
  desc "Seatbelt for AI coding agents: checks every tool call against plain-English laws"
  homepage "https://github.com/retvest/RIL"
  version "0.4.3"
  license :cannot_represent

  on_macos do
    on_arm do
      url "https://github.com/retvest/RIL/releases/download/v#{version}/ril-#{version}-aarch64-apple-darwin.tar.gz"
      sha256 "820c75fe1fd13817ef1e211d076cda20367d26faecb9498dd5bf271b868c1e25"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/retvest/RIL/releases/download/v#{version}/ril-#{version}-aarch64-unknown-linux-gnu.tar.gz"
      sha256 "63f63ded1263db6dcba69db84b9dafe9e34b4cff9b4a00fb1e123f7d69671487"
    end
    on_intel do
      url "https://github.com/retvest/RIL/releases/download/v#{version}/ril-#{version}-x86_64-unknown-linux-gnu.tar.gz"
      sha256 "79f9f33d63c69fb2d3b1afb720faa8068fc20f9fb3e111dea98d35aca6344868"
    end
  end

  def install
    bin.install "ril"
  end

  def caveats
    <<~EOS
      Turn the seatbelt on in a project:
        cd your-project && ril seatbelt install --agent claude-code
    EOS
  end

  test do
    assert_match version.to_s, shell_output("#{bin}/ril --version")
  end
end
